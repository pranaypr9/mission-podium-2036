"""Private training logs, endurance summaries and evidence-based coaching."""

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
import json
import time
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import delete, insert, select, update

from .analysis import SPORTS
from .db import coach_goals, engine, recovery_checkins, training_sessions, users, videos
from .guardians import guardian_access, participant

router = APIRouter(prefix='/api/training')
INDIA = timezone(timedelta(hours=5, minutes=30))
DISTANCE_ACTIVITIES = ('running', 'walking', 'cycling')


def today():
    return datetime.now(INDIA).date()


class LogDay(BaseModel):
    day: date

    @model_validator(mode='after')
    def validate_day(self):
        if not date(1900, 1, 1) <= self.day <= today():
            raise ValueError('Select a date on or before today.')
        return self


class Session(LogDay):
    sport: str
    activity: Literal['running', 'walking', 'cycling', 'practice']
    seconds: int = Field(ge=1, le=86400)
    distance_m: int | None = Field(default=None, ge=1, le=1_000_000)
    rpe: int = Field(ge=0, le=10)

    @model_validator(mode='after')
    def validate_activity(self):
        if self.sport not in SPORTS:
            raise ValueError('Choose a supported sport.')
        if self.distance_m is not None and self.activity not in DISTANCE_ACTIVITIES:
            raise ValueError('Distance applies to running, walking or cycling.')
        return self


class Recovery(LogDay):
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    soreness: int = Field(ge=0, le=10)
    pain: bool
    restricted: bool


class Goal(BaseModel):
    goal: Literal['technique', 'consistency', 'endurance']


def endurance_totals(rows):
    output = {}
    for activity in DISTANCE_ACTIVITIES:
        matching = [row for row in rows if row['activity'] == activity]
        measured = [row for row in matching if row['distance_m'] is not None]
        distance = sum(row['distance_m'] for row in measured)
        timed_distance = sum(row['seconds'] for row in measured)
        output[activity] = {
            'sessions': len(matching),
            'measured_sessions': len(measured),
            'minutes': round(sum(row['seconds'] for row in matching) / 60, 1),
            'distance_m': distance,
            'pace_seconds_per_km': round(timed_distance * 1000 / distance, 1) if distance else None,
        }
    return output


def workload(rows):
    return round(sum(row['seconds'] * row['rpe'] for row in rows) / 60, 1)


def coaching_plan(goal, week, recovery, clip):
    """Select a review task from the athlete's goal and the evidence available."""
    if recovery and (recovery['pain'] or recovery['restricted']):
        return {'focus': 'health_hold', 'basis': 'reported_restriction'}
    if goal == 'technique':
        biomechanics = (clip or {}).get('biomechanics', {})
        joints = biomechanics.get('joints', {})
        if joints:
            joint = max(joints, key=lambda key: joints[key]['samples'])
            moments = biomechanics.get('review_moments', [])
            moment = next((item for item in moments if item['joint'] == joint), None)
            return {
                'focus': 'review_video', 'basis': 'pose_observations',
                'joint': joint, 'seconds': moment['seconds'] if moment else None,
                'video_id': clip['id'],
            }
        return {'focus': 'record_drill', 'basis': 'no_pose_evidence'}
    if goal == 'endurance':
        measured = sum(group['measured_sessions'] for group in endurance_totals(week).values())
        if measured:
            return {'focus': 'review_pace', 'basis': 'distance_sessions', 'count': measured}
        return {'focus': 'record_distance', 'basis': 'no_distance_sessions'}
    if week:
        return {'focus': 'review_schedule', 'basis': 'recent_sessions', 'count': len(week)}
    return {'focus': 'record_session', 'basis': 'no_recent_sessions'}


def upsert_owned(connection, table, owner, values, *extra, **new_fields):
    # Lock the owner before checking for an existing row, including first saves.
    connection.execute(update(users).where(users.c.id == owner).values(created=users.c.created))
    changed = connection.execute(update(table).where(table.c.owner == owner, *extra).values(**values)).rowcount
    if not changed:
        connection.execute(insert(table).values(owner=owner, **new_fields, **values))


@router.get('')
def dashboard(user=Depends(participant)):
    owner = user['id']
    end = today()
    week_start = end - timedelta(days=6)
    previous_start = end - timedelta(days=13)
    history_start = end - timedelta(days=27)
    with engine.connect() as connection:
        rows = [dict(row) for row in connection.execute(
            select(training_sessions).where(training_sessions.c.owner == owner)
            .order_by(training_sessions.c.day.desc(), training_sessions.c.created.desc()),
        ).mappings()]
        recovery = [dict(row) for row in connection.execute(
            select(recovery_checkins).where(recovery_checkins.c.owner == owner)
            .order_by(recovery_checkins.c.day.desc()),
        ).mappings()]
        goal = connection.execute(select(coach_goals.c.goal).where(coach_goals.c.owner == owner)).scalar() or 'technique'
        clip = None
        if goal == 'technique':
            candidate = connection.execute(select(videos.c.id, videos.c.result).where(
                videos.c.owner == owner, videos.c.status == 'complete', videos.c.sport == user['sport'],
            ).order_by(videos.c.created.desc()).limit(1)).first()
            if candidate and candidate.result:
                clip = dict(json.loads(candidate.result), id=candidate.id)

    week = [row for row in rows if row['day'] >= week_start]
    previous = [row for row in rows if previous_start <= row['day'] < week_start]
    plan = coaching_plan(goal, week, recovery[0] if recovery else None, clip)
    by_day = defaultdict(list)
    for row in rows:
        if row['day'] >= history_start:
            by_day[row['day']].append(row)
    days = []
    for offset in range(27, -1, -1):
        day = end - timedelta(days=offset)
        daily = by_day[day]
        days.append({'day': day, 'load': workload(daily), 'sessions': len(daily)})
    return {
        'today': end, 'goal': goal, 'coach': plan,
        'sessions': rows, 'recovery': recovery, 'daily_load': days,
        'endurance': {'recent': endurance_totals(week), 'previous': endurance_totals(previous)},
        'weekly_load': workload(week), 'prior_load': workload(previous),
    }


@router.post('/sessions', status_code=201)
def add_session(body: Session, user=Depends(participant)):
    entry = str(uuid4())
    with engine.begin() as connection:
        guardian_access(user, connection, write=True)
        connection.execute(insert(training_sessions).values(
            id=entry, owner=user['id'], created=time.time(), **body.model_dump(),
        ))
    return {'id': entry}


@router.delete('/sessions/{entry}')
def remove_session(entry: str, user=Depends(participant)):
    with engine.begin() as connection:
        guardian_access(user, connection, write=True)
        changed = connection.execute(delete(training_sessions).where(
            training_sessions.c.id == entry, training_sessions.c.owner == user['id'],
        )).rowcount
        if not changed:
            raise HTTPException(404, 'Session not found.')
    return {'ok': True}


@router.put('/recovery')
def save_recovery(body: Recovery, user=Depends(participant)):
    with engine.begin() as connection:
        guardian_access(user, connection, write=True)
        upsert_owned(connection, recovery_checkins, user['id'], body.model_dump(),
                     recovery_checkins.c.day == body.day, id=str(uuid4()))
    return {'ok': True}


@router.delete('/recovery/{day}')
def remove_recovery(day: date, user=Depends(participant)):
    with engine.begin() as connection:
        guardian_access(user, connection, write=True)
        changed = connection.execute(delete(recovery_checkins).where(
            recovery_checkins.c.day == day, recovery_checkins.c.owner == user['id'],
        )).rowcount
        if not changed:
            raise HTTPException(404, 'Check-in not found.')
    return {'ok': True}


@router.put('/goal')
def save_goal(body: Goal, user=Depends(participant)):
    with engine.begin() as connection:
        guardian_access(user, connection, write=True)
        upsert_owned(connection, coach_goals, user['id'], body.model_dump())
    return {'ok': True}
