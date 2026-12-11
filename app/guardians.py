"""Guardian-managed youth access and consent audit."""

import logging
import time
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, insert, or_, select, update

from .db import (
    DATA, coach_goals, discarded_videos, engine, guardian_accounts, guardian_audit,
    recovery_checkins, training_sessions, users, videos,
)
from .security import auth
from .media import remove_recording_files

router = APIRouter()
CONSENT_VERSION = '1'
log = logging.getLogger('podium')


def guardian_access(user, connection=None, *, write=False):
    """Serialize youth writes with consent changes and deny non-participant roles."""
    if user['role'] == 'athlete':
        return user
    if user['role'] != 'guardian':
        raise HTTPException(403, 'This action is not available for your role.')

    if connection is None:
        with engine.connect() as connection:
            return guardian_access(user, connection)

    active = (
        guardian_accounts.c.owner == user['id'],
        guardian_accounts.c.verification == 'verified',
        guardian_accounts.c.consent_version == CONSENT_VERSION,
    )
    if write:
        if 'consent_epoch' in user:
            active += (guardian_accounts.c.updated == user['consent_epoch'],)
        statement = update(guardian_accounts).where(*active).values(updated=guardian_accounts.c.updated)
        if connection.execute(statement).rowcount:
            return user
    else:
        epoch = connection.execute(select(guardian_accounts.c.updated).where(*active)).scalar()
        if epoch is not None:
            return dict(user, consent_epoch=epoch)
    if write:
        raise HTTPException(403, 'Guardian consent changed. Reload and try again.')
    else:
        raise HTTPException(403, 'Verified guardian consent is required.')


def participant(user=Depends(auth)):
    return guardian_access(user)


def audit(connection, owner, actor, action, reference=None):
    connection.execute(insert(guardian_audit).values(
        id=str(uuid4()), owner=owner, actor=actor, action=action,
        reference=reference, created=time.time(),
    ))


def discard_youth_data(connection, owner):
    pending = select(videos.c.path).where(videos.c.owner == owner)
    connection.execute(insert(discarded_videos).from_select(['path'], pending))
    for table in (videos, coach_goals, training_sessions, recovery_checkins):
        connection.execute(delete(table).where(table.c.owner == owner))


def remove_discarded_files():
    with engine.connect() as connection:
        paths = connection.execute(select(discarded_videos.c.path).limit(100)).scalars().all()
    for path in paths:
        try:
            remove_recording_files(DATA / 'videos' / path)
        except OSError:
            log.debug('Waiting to remove a withdrawn recording', exc_info=True)
            continue
        with engine.begin() as connection:
            connection.execute(delete(discarded_videos).where(discarded_videos.c.path == path))


class Consent(BaseModel):
    grant: bool
    version: str = Field(max_length=20)


class Review(BaseModel):
    verified: bool
    reference: str = Field(min_length=3, max_length=150)

    @field_validator('reference', mode='before')
    @classmethod
    def trim_reference(cls, value):
        return value.strip() if isinstance(value, str) else value


def require_role(user, role):
    if user['role'] != role:
        raise HTTPException(403, 'This action is not available for your role.')


@router.get('/api/guardian')
def guardian_status(user=Depends(auth)):
    require_role(user, 'guardian')
    with engine.connect() as connection:
        state = connection.execute(select(guardian_accounts).where(
            guardian_accounts.c.owner == user['id'],
        )).mappings().one()
        history = connection.execute(select(guardian_audit.c.action, guardian_audit.c.created).where(
            guardian_audit.c.owner == user['id'],
        ).order_by(guardian_audit.c.created.desc()).limit(30)).mappings().all()
    return {
        'verification': state['verification'],
        'active': state['verification'] == 'verified' and state['consent_version'] == CONSENT_VERSION,
        'consent_version': CONSENT_VERSION,
        'history': [dict(entry) for entry in history],
    }


@router.put('/api/guardian/consent')
def consent(body: Consent, user=Depends(auth)):
    require_role(user, 'guardian')
    if body.version != CONSENT_VERSION:
        raise HTTPException(409, 'Reload to review the current consent terms.')
    with engine.begin() as connection:
        state = guardian_accounts.c
        statement = update(guardian_accounts).where(state.owner == user['id'])
        if body.grant:
            changed = connection.execute(statement.where(
                state.verification == 'verified',
                or_(state.consent_version.is_(None), state.consent_version != CONSENT_VERSION),
            ).values(consent_version=CONSENT_VERSION, updated=time.time())).rowcount
            if changed:
                audit(connection, user['id'], user['id'], 'consent_granted', CONSENT_VERSION)
            elif connection.execute(select(state.verification).where(state.owner == user['id'])).scalar() != 'verified':
                raise HTTPException(403, 'An administrator must verify your guardianship first.')
        else:
            changed = connection.execute(statement.where(state.consent_version.is_not(None)).values(
                consent_version=None, updated=time.time(),
            )).rowcount
            if changed:
                discard_youth_data(connection, user['id'])
                audit(connection, user['id'], user['id'], 'consent_withdrawn', CONSENT_VERSION)
    if not body.grant:
        remove_discarded_files()
    return guardian_status(user)


@router.get('/api/admin/guardians')
def guardians(user=Depends(auth)):
    require_role(user, 'admin')
    statement = select(users.c.id, users.c.name, users.c.email, guardian_accounts.c.verification).join(
        guardian_accounts, guardian_accounts.c.owner == users.c.id,
    ).order_by(guardian_accounts.c.updated)
    with engine.connect() as connection:
        return [dict(entry) for entry in connection.execute(statement).mappings()]


@router.put('/api/admin/guardians/{owner}')
def review_guardian(owner: str, body: Review, user=Depends(auth)):
    require_role(user, 'admin')
    status = 'verified' if body.verified else 'suspended'
    state = guardian_accounts.c
    with engine.begin() as connection:
        values = {'verification': status, 'updated': time.time()}
        if not body.verified:
            values['consent_version'] = None
        changed = connection.execute(update(guardian_accounts).where(
            state.owner == owner, state.verification != status,
        ).values(**values)).rowcount
        if not changed and connection.execute(select(state.owner).where(state.owner == owner)).scalar() is None:
            raise HTTPException(404, 'Guardian account not found.')
        if changed:
            if not body.verified:
                discard_youth_data(connection, owner)
            audit(connection, owner, user['id'], status, body.reference)
    if not body.verified:
        remove_discarded_files()
    return {'verification': status}
