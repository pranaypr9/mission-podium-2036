"""Opt-in sports network. Scouting access and feed publishing are independent."""
import time
import re
import uuid
from datetime import date
from typing import Literal

import cv2
import numpy as np
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import (Boolean, Column, Float, ForeignKey, LargeBinary, String, Table,
                        Text, and_, delete, insert, or_, select, update)
from sqlalchemy.exc import IntegrityError

from .analysis import SPORTS
from .athlete_profiles import load_sport_profiles
from .db import DATA, athlete_profiles as profiles, engine, meta, users, videos
from .media import browser_copy, VIDEO_TYPES
from .security import auth

router = APIRouter(prefix='/api/network')
PROS = ('scout', 'academy', 'coach', 'sponsor')
OPENINGS = ('Trial', 'Scholarship', 'Tournament', 'Sponsorship', 'Job')
AWARDS = ('Medal', 'Certificate', 'Achievement')
members = Table('network_members', meta,
    Column('owner', ForeignKey('users.id'), primary_key=True),
    Column('active', Boolean, nullable=False),
    Column('seen', Float, nullable=False, default=0))
posts = Table('network_posts', meta,
    Column('id', String(36), primary_key=True),
    Column('author', ForeignKey('users.id'), nullable=False, index=True),
    Column('kind', String(24), nullable=False),
    Column('sport', String(40), nullable=False),
    Column('body', Text, nullable=False),
    Column('created', Float, nullable=False, index=True),
    Column('video', String(36), index=True),
    Column('photo', LargeBinary),
    Column('verified', Boolean, default=False, nullable=False))
events = Table('network_events', meta,
    Column('id', String(36), primary_key=True),
    Column('actor', ForeignKey('users.id'), nullable=False, index=True),
    Column('recipient', ForeignKey('users.id'), nullable=False, index=True),
    Column('kind', String(24), nullable=False),
    Column('post', ForeignKey('network_posts.id'), index=True),
    Column('body', Text, nullable=False, default=''),
    Column('created', Float, nullable=False, index=True),
    Column('dedup', String(180), unique=True))

def uid():
    return str(uuid.uuid4())


def check(ok, message='Network access unavailable.', status=403):
    if not ok:
        raise HTTPException(status, message)


def eligible():
    today = date.today()
    try:
        cutoff = today.replace(year=today.year - 18)
    except ValueError:  # Leap day
        cutoff = date(today.year - 18, 2, 28)
    return and_(users.c.id.not_in(arena.suspended()), or_(and_(users.c.role == 'athlete', or_(profiles.c.date_of_birth.is_(None),
                and_(profiles.c.date_of_birth != '', profiles.c.date_of_birth <= cutoff.isoformat()))),
               and_(users.c.role.in_(PROS), users.c.verified)))


accounts = users.outerjoin(profiles, users.c.id == profiles.c.owner)
directory = accounts.join(members, members.c.owner == users.c.id)


def member(c, who):
    return c.execute(select(users.c.role, members.c.seen).select_from(directory).where(
        users.c.id == who, members.c.active, eligible())).first()


def require_member(u=Depends(auth)):
    with engine.connect() as c:
        check(member(c, u['id']))
    return u


@router.put('/membership')
def membership(active: bool, u=Depends(auth)):
    with engine.begin() as c:
        if active:
            check(c.scalar(select(users.c.id).select_from(accounts).where(users.c.id == u['id'], eligible())))
        if not c.execute(update(members).where(members.c.owner == u['id']).values(active=active)).rowcount:
            c.execute(insert(members).values(owner=u['id'], active=active))
    return {'active': active}


def pair(a, b):
    return or_(and_(events.c.actor == a, events.c.recipient == b),
               and_(events.c.actor == b, events.c.recipient == a))


def notify(c, actor, recipient, kind, post=None, body='', key=None):
    c.execute(insert(events).values(id=uid(), actor=actor, recipient=recipient,
              kind=kind, post=post, body=body, created=time.time(), dedup=key))


def remove_media_posts(c, video):
    ids = select(posts.c.id).where(posts.c.video == video)
    c.execute(delete(events).where(events.c.post.in_(ids)))
    c.execute(delete(posts).where(posts.c.video == video))


def read_photo(photo):
    raw = photo.file.read(5 * 1024 * 1024 + 1)
    check(0 < len(raw) <= 5 * 1024 * 1024, 'Choose a photo up to 5 MB.', 413)
    check(raw.startswith((b'\xff\xd8\xff', b'\x89PNG\r\n\x1a\n')), 'Use JPEG or PNG.', 415)
    try:
        pixels = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
        check(pixels is not None, 'Invalid photo.', 422)
        scale = min(1, 1600 / max(pixels.shape[:2]))
        if scale < 1:
            pixels = cv2.resize(pixels, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        image = cv2.imencode('.jpg', pixels)[1].tobytes()
    except cv2.error:
        raise HTTPException(422, 'Invalid photo.')
    return image


@router.post('/posts', status_code=201)
def publish(body: str = Form(max_length=3000), kind: str = Form(), sport: str = Form(),
            video: str = Form(''), consent: bool = Form(False),
            photo: UploadFile | None = File(None), u=Depends(require_member)):
    check(body.strip() and sport in SPORTS and kind in ('Update', 'Story', 'Reel', *OPENINGS, *AWARDS),
          'Choose a sport and enter a description.', 422)
    if kind == 'Reel':
        check(video, 'Choose a completed recording for your reel.',422)
    if kind in OPENINGS:
        check(u['role'] in PROS and u['verified'])
    image = None
    if kind in AWARDS:
        check(not video, 'Share recordings as updates.', 422)
    if photo or video:
        check(consent and not (photo and video), 'Confirm permission for one attachment.', 422)
    if photo:
        image = read_photo(photo)
    pid = uid()
    with engine.begin() as c:
        if video:
            check(c.scalar(select(videos.c.id).where(videos.c.owner == u['id'],
                  videos.c.status == 'complete', videos.c.id == video, videos.c.sport == sport)),
                  'Select your own completed recording for this sport.', 422)
        c.execute(insert(posts).values(id=pid, author=u['id'], created=time.time(), body=body.strip(),
                  kind=kind, sport=sport, photo=image, video=video or None))
        for tag in set(re.findall(r'@([0-9a-f]{8})\b',body)):
            targets=c.execute(select(users.c.id).select_from(directory).where(
                users.c.id.startswith(tag), members.c.active, eligible())).scalars().all()
            if len(targets)==1 and targets[0]!=u['id'] and arena.allowed(c,u['id'],targets[0]):
                notify(c,u['id'],targets[0],'mention',pid)
    return {'id': pid}


@router.get('/media/{pid}')
def media(pid: str, u=Depends(auth)):
    with engine.connect() as c:
        p = c.execute(select(posts).where(posts.c.id == pid, arena.recent(posts))).mappings().first()
        check(p and arena.allowed(c,u['id'],p['author']) and member(c, p['author']) and (member(c, u['id']) or
              (u['role'] == 'admin' and p['kind'] in AWARDS)), 'Media unavailable.', 404)
        if p['photo']:
            return Response(p['photo'], media_type='image/jpeg')
        filename = c.scalar(select(videos.c.path).where(videos.c.id == p['video'],
                            videos.c.owner == p['author'], videos.c.status == 'complete'))
        check(filename, 'Recording unavailable.', 404)
        path = DATA / 'videos' / filename
        if browser_copy(path).is_file():
            path = browser_copy(path)
        check(path.is_file(), 'Recording unavailable.', 404)
        return FileResponse(path, media_type=VIDEO_TYPES.get(path.suffix.lower(), 'application/octet-stream'))


@router.delete('/posts/{pid}')
def remove_post(pid: str, u=Depends(auth)):
    with engine.begin() as c:
        check(c.scalar(select(posts.c.author).where(posts.c.id == pid)) == u['id'])
        c.execute(delete(events).where(events.c.post == pid))
        c.execute(delete(posts).where(posts.c.id == pid))
    return {'ok': True}


class Interaction(BaseModel):
    kind: Literal['follow','request','accept','disconnect','message','endorse','like','comment','repost','apply']
    target: str = Field(max_length=36)
    body: str = Field(default='', max_length=1500)


@router.post('/actions')
def interact(b: Interaction, u=Depends(require_member)):
    actor, target, kind, text = u['id'], b.target, b.kind, b.body.strip()
    pid = None
    with engine.begin() as c:
        if kind in ('like', 'comment', 'repost', 'apply'):
            pid = target
            post = c.execute(select(posts.c.author, posts.c.kind).where(posts.c.id == pid, arena.recent(posts))).first()
            check(post, 'Post unavailable.', 404)
            target = post.author
            if kind == 'apply':
                check(post.kind in OPENINGS and actor != target)
        else:
            check(actor != target)
        other = member(c, target)
        check(other and arena.allowed(c,actor,target), 'Member unavailable.', 404)
        key = f'{actor}:{kind}:{pid or target}'
        if kind in ('request', 'accept', 'disconnect', 'message', 'endorse'):
            link = c.execute(select(events).where(pair(actor, target),
                             events.c.kind.in_(['request','connected']))).mappings().first()
            if kind == 'disconnect':
                check(link)
                c.execute(delete(events).where(events.c.id == link['id']))
                return {'ok': True}
            if kind == 'accept':
                check(link and link['kind'] == 'request' and link['recipient'] == actor)
                c.execute(update(events).where(events.c.id == link['id']).values(
                          actor=actor, recipient=target, kind='connected', created=time.time()))
                return {'ok': True}
            if kind == 'request':
                check(not link, 'Already requested or connected.', 409)
                key = 'pair:' + ':'.join(sorted((actor, target)))
            else:
                check(link and link['kind'] == 'connected', 'Connect first.')
            if kind == 'endorse':
                check(u['role'] == 'coach' and u['verified'] and other.role == 'athlete')
                check(0 < len(text) <= 80, 'Enter a skill up to 80 characters.', 422)
                key += ':' + text.lower()
        if kind in ('comment', 'message'):
            check(text, 'Enter a message.', 422)
            key = None
        elif kind == 'like':
            text = text if text in ('Celebrate', 'Support', 'Inspiring') else ''
            previous = c.execute(select(events.c.body).where(events.c.dedup == key)).first()
            if previous:
                if previous.body == text:
                    c.execute(delete(events).where(events.c.dedup == key))
                else:
                    c.execute(update(events).where(events.c.dedup == key).values(body=text, created=time.time()))
                return {'ok': True}
        elif kind in ('follow', 'repost', 'apply', 'endorse'):
            if c.execute(delete(events).where(events.c.dedup == key)).rowcount:
                return {'ok': True}
        try:
            notify(c, actor, target, kind, pid, text if kind in ('message','comment','endorse','like') else '', key)
        except IntegrityError:
            raise HTTPException(409, 'Already recorded.')
    return {'ok': True}


def post_query():
    return select(posts.c.id, posts.c.kind, posts.c.author, posts.c.sport, posts.c.created,
                  posts.c.body, posts.c.verified, posts.c.photo.is_not(None).label('photo'),
                  posts.c.video.is_not(None).label('video'))


@router.get('/awards')
def awards(u=Depends(auth)):
    check(u['role'] == 'admin')
    with engine.connect() as c:
        return [dict(r) for r in c.execute(post_query().add_columns(users.c.name).join_from(
            posts, directory, posts.c.author == users.c.id).where(members.c.active, eligible(),
            posts.c.kind.in_(AWARDS))).mappings()]


@router.put('/awards/{pid}')
def certify(pid: str, verified: bool, u=Depends(auth)):
    check(u['role'] == 'admin')
    with engine.begin() as c:
        check(c.execute(update(posts).where(posts.c.id == pid, posts.c.kind.in_(AWARDS))
              .values(verified=verified)).rowcount, 'Achievement unavailable.', 404)
    return {'ok': True}


@router.get('/messages/{peer}')
def conversation(peer: str, u=Depends(require_member)):
    with engine.connect() as c:
        between = pair(u['id'], peer)
        check(member(c, peer) and arena.allowed(c,u['id'],peer) and c.scalar(select(events.c.id).where(between, events.c.kind == 'connected')))
        return [dict(actor=r.actor, created=r.created, body=r.body,
                     image=r.dedup.split(':')[1] if r.dedup and r.dedup.startswith('attachment:') else None)
                for r in c.execute(select(events.c.actor, events.c.created, events.c.body, events.c.dedup)
                .where(between, events.c.kind == 'message').order_by(events.c.created)).mappings()]


@router.put('/seen')
def seen(u=Depends(require_member)):
    with engine.begin() as c:
        c.execute(update(members).where(members.c.owner == u['id']).values(seen=time.time()))
    return {'ok': True}


@router.get('')
def network(u=Depends(auth)):
    who = u['id']
    with engine.connect() as c:
        check(c.scalar(select(users.c.id).select_from(accounts).where(users.c.id == who, eligible())),
              'Only adult athletes and verified sports professionals can join.')
        account = member(c, who)
        if not account:
            return {'active': False}
        people = {}
        query = select(users.c.id, users.c.name, users.c.role, users.c.verified, users.c.region,
                       users.c.sport, users.c.bio, users.c.visible, profiles.c.experience, profiles.c.competition_level,
                       profiles.c.sport_profiles, profiles.c.district).select_from(directory).where(members.c.active, eligible(), users.c.id.not_in(arena.excluded(who)))
        for row in c.execute(query).mappings():
            item = dict(row)
            district = item.pop('district')
            if item['role']=='athlete' and c.scalar(select(arena.r.id).where(arena.r.kind=='league',arena.r.owner==item['id'])):
                item['district']=district or ''
            visible = item.pop('visible')
            item['discoverable'] = visible and u['role'] in ('scout', 'academy') and u['verified']
            details = load_sport_profiles(item.pop('sport_profiles') or '{}').get(item['sport'], {})
            item['position'] = details.get('primary_position') or details.get('discipline') or ''
            people[item['id']] = item
        feed = [dict(r) for r in c.execute(post_query().where(posts.c.author.in_(people),arena.recent(posts))
                .order_by(posts.c.created.desc())).mappings()]
        mine = or_(events.c.actor == who, events.c.recipient == who)
        public = events.c.kind.in_(['like', 'comment', 'repost', 'endorse', 'follow'])
        # Never include private message bodies in the directory, feed or alerts.
        query = select(events.c.id, events.c.actor, events.c.recipient, events.c.kind, events.c.post,
                       events.c.created, events.c.body).where(events.c.actor.in_(people),
                       events.c.recipient.in_(people), or_(mine, public),
                       or_(events.c.post.is_(None),events.c.post.in_([p['id'] for p in feed])),
                       events.c.kind != 'message').order_by(events.c.created.desc())
        actions = [dict(r) for r in c.execute(query).mappings()]
        connected = {r['actor'] if r['recipient'] == who else r['recipient']
                     for r in actions if r['kind'] == 'connected'}
        alerts = [r for r in actions if r['recipient'] == who and r['actor'] != who]
        messages = select(events.c.actor, events.c.created, events.c.kind).where(
            events.c.kind == 'message', events.c.recipient == who, events.c.actor.in_(connected)
        ).order_by(events.c.created.desc()).limit(100)
        alerts.extend(dict(r) for r in c.execute(messages).mappings())
        alerts.sort(key=lambda r: r['created'], reverse=True)
        return dict(active=True, people=people, posts=feed, actions=actions, arena=arena.activity(c,who,people,feed),
                    alerts=alerts, seen=account.seen)


from . import arena
