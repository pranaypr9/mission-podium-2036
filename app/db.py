import os
from pathlib import Path
from sqlalchemy import create_engine, MetaData, Table, Column, String, Integer, Text, Boolean, Float, ForeignKey, Date, UniqueConstraint
DATA=Path(os.environ.get('DATA_DIR','data')).resolve(); DATA.mkdir(parents=True,exist_ok=True)
url=os.environ.get('DATABASE_URL',f'sqlite:///{DATA / "podium.db"}')
if url.startswith('postgres://'): url=url.replace('postgres://','postgresql+psycopg://',1)
if url.startswith('postgresql://'): url=url.replace('postgresql://','postgresql+psycopg://',1)
engine=create_engine(url,pool_pre_ping=True,connect_args={'check_same_thread':False,'timeout':30} if url.startswith('sqlite') else {})
meta=MetaData()
users=Table('users',meta,Column('id',String(36),primary_key=True),Column('email',String(254),unique=True,nullable=False),Column('password',String(256),nullable=False),Column('name',String(100),nullable=False),Column('role',String(20),nullable=False),Column('sport',String(40),nullable=False),Column('region',String(100),nullable=False),Column('bio',Text,nullable=False,default=''),Column('verified',Boolean,nullable=False,default=False),Column('visible',Boolean,nullable=False,default=False),Column('exposures',Integer,nullable=False,default=0),Column('created',Float,nullable=False))
sessions=Table('sessions',meta,Column('token',String(64),primary_key=True),Column('user_id',ForeignKey('users.id'),nullable=False),Column('expires',Float,nullable=False))
videos=Table('videos',meta,Column('id',String(36),primary_key=True),Column('owner',ForeignKey('users.id'),nullable=False,index=True),Column('sport',String(40),nullable=False),Column('title',String(150),nullable=False),Column('path',String(255),nullable=False),Column('status',String(20),nullable=False,index=True),Column('result',Text),Column('error',Text),Column('created',Float,nullable=False),Column('started',Float),Column('shared',Boolean,nullable=False,default=False))
trials=Table('trials',meta,Column('id',String(36),primary_key=True),Column('scout',ForeignKey('users.id'),nullable=False),Column('athlete',ForeignKey('users.id'),nullable=False),Column('title',String(150),nullable=False),Column('details',Text,nullable=False),Column('status',String(20),nullable=False),Column('created',Float,nullable=False))
views=Table('views',meta,Column('scout',ForeignKey('users.id'),primary_key=True),Column('athlete',ForeignKey('users.id'),primary_key=True),Column('last',Float,nullable=False))

guardian_accounts = Table(
    'guardian_accounts', meta,
    Column('owner', ForeignKey('users.id'), primary_key=True),
    Column('verification', String(20), nullable=False),
    Column('consent_version', String(20)),
    Column('updated', Float, nullable=False),
)
guardian_audit = Table(
    'guardian_audit', meta,
    Column('id', String(36), primary_key=True),
    Column('owner', ForeignKey('users.id'), nullable=False, index=True),
    Column('actor', ForeignKey('users.id'), nullable=False),
    Column('action', String(20), nullable=False),
    Column('reference', String(150)),
    Column('created', Float, nullable=False),
)
discarded_videos = Table('discarded_videos', meta, Column('path', String(255), primary_key=True))
training_sessions = Table(
    'training_sessions', meta,
    Column('id', String(36), primary_key=True),
    Column('owner', ForeignKey('users.id'), nullable=False, index=True),
    Column('day', Date, nullable=False),
    Column('sport', String(40), nullable=False),
    Column('activity', String(20), nullable=False),
    Column('seconds', Integer, nullable=False),
    Column('distance_m', Integer),
    Column('rpe', Integer, nullable=False),
    Column('created', Float, nullable=False),
)
recovery_checkins = Table(
    'recovery_checkins', meta,
    Column('id', String(36), primary_key=True),
    Column('owner', ForeignKey('users.id'), nullable=False),
    Column('day', Date, nullable=False),
    Column('sleep_hours', Float),
    Column('soreness', Integer, nullable=False),
    Column('pain', Boolean, nullable=False),
    Column('restricted', Boolean, nullable=False),
    UniqueConstraint('owner', 'day', name='uq_recovery_owner_day'),
)
coach_goals = Table(
    'coach_goals', meta,
    Column('owner', ForeignKey('users.id'), primary_key=True),
    Column('goal', String(20), nullable=False),
)
athlete_profiles = Table(
    'athlete_profiles', meta,
    Column('owner', ForeignKey('users.id'), primary_key=True),
    Column('date_of_birth', String(10)),
    Column('gender', String(30)),
    Column('state', String(100)),
    Column('district', String(100)),
    Column('height_cm', Float),
    Column('weight_kg', Float),
    Column('experience', String(40)),
    Column('competition_level', String(40)),
    Column('bio', Text, nullable=False, default=''),
    Column('profile_picture', String(255)),
    Column('sport_profiles', Text, nullable=False, default='{}'),
    Column('profile_completed', Boolean, nullable=False, default=False),
    Column('updated', Float, nullable=False),
)

def init(): meta.create_all(engine)
