"""Additional network controls. Keep identity, visibility and connections in network.py."""
from datetime import datetime, timedelta
import time
import cv2

from fastapi import APIRouter, Depends, File, UploadFile, Request, Form, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import Column, Table, ForeignKey, Float, String, Text, LargeBinary, select, insert, delete, update, or_, func
from sqlalchemy.exc import IntegrityError

from .db import meta, users, engine, training_sessions, videos
from .training import today
from .security import auth
from .analysis import SPORTS

router = APIRouter(prefix='/api/network')

records = Table('sports_activity', meta,
    Column('id', String(36), primary_key=True),
    Column('owner', ForeignKey('users.id'), index=True, nullable=False),
    Column('kind', String(24), nullable=False, index=True),
    Column('target', String(120), nullable=False),
    Column('body', Text, nullable=False),
    Column('status', String(20), nullable=False),
    Column('stamp', Float, nullable=False),
    Column('unique_key', String(220), unique=True),
    Column('image', LargeBinary))
r = records.c


def suspended():
    return select(r.target).where(r.kind == 'suspend')


def excluded(who):
    return select(r.target).where(r.kind == 'block', r.owner == who).union(
        select(r.owner).where(r.kind == 'block', r.target == who))


def allowed(c, who, peer):
    return not c.scalar(select(r.id).where(r.kind == 'block',
        or_((r.owner == who) & (r.target == peer), (r.target == who) & (r.owner == peer))))


def recent(posts):
    return or_(posts.c.kind != 'Story', posts.c.created > time.time() - 86400)


def week():
    return today() - timedelta(days=today().weekday())


def scores(c, ids):
    result = {uid: {'days': 0, 'clips': 0} for uid in ids}
    t = training_sessions.c
    for uid, n in c.execute(select(t.owner, func.count(t.day.distinct())).where(
            t.owner.in_(ids), t.day >= week(), t.day <= today()).group_by(t.owner)):
        result[uid]['days'] = n
    v = videos.c
    from .training import INDIA
    start = datetime.combine(week(), datetime.min.time(), INDIA).timestamp()
    for uid, n in c.execute(select(v.owner, func.count(v.id)).where(
            v.owner.in_(ids), v.created >= start, v.status == 'complete').group_by(v.owner)):
        result[uid]['clips'] = n
    return result


def activity(c, who, people, feed):
    ids = set(people)
    public = ('map','league','cover','portrait','schedule','club')
    q = select(r.id, r.owner, r.kind, r.target, r.body, r.status, r.stamp).where(
        r.owner.in_(ids), or_(r.owner == who, r.kind.in_(public),
        (r.target == who) & r.kind.in_(['duel','offer'])))
    items = []
    entrants = set()
    available = {p['id'] for p in feed}
    for row in c.execute(q.order_by(r.stamp.desc())).mappings():
        k = row['kind']
        if k in ('presence','typing','read','attachment','suspend','report'):
            continue
        if k in ('save','schedule') and row['target'] not in available:
            continue
        if k in ('offer','duel','shortlist') and row['target'] not in ids:
            continue
        if k == 'league':
            entrants.add(row['owner'])
        if k == 'block':
            items.append(dict(row, body=c.scalar(select(users.c.name).where(users.c.id == row['target']))))
        else:
            items.append(dict(row))
    board = scores(c, entrants | {who})
    for item in items:
        if item['kind']=='duel' and item['status']=='accepted' and item['body'].startswith(str(week())):
            board.update(scores(c, [item['owner'], item['target']]))
    return dict(items=items, board=board, week=str(week()), today=str(today()))


# Import after visibility helpers so network.py can use them in its routes.
from .network import require_member, member, check, uid, events, posts, pair, notify, read_photo


class Change(BaseModel):
    kind: str = Field(max_length=24)
    target: str = Field(default='', max_length=120)
    body: str = Field(default='', max_length=600)


def connected(c, a, b):
    return member(c, b) and allowed(c,a,b) and c.scalar(select(events.c.id).where(
        pair(a,b), events.c.kind=='connected'))


def put(c, owner, kind, target='', body='', key=None, image=None, status='active'):
    rid = uid()
    c.execute(insert(records).values(id=rid, owner=owner, kind=kind, target=target, body=body,
        unique_key=key, status=status, stamp=time.time(), image=image))
    return rid


@router.post('/activity')
def change(b: Change, u=Depends(require_member)):
    a, k, t, body = u['id'], b.kind, b.target.strip(), b.body.strip()
    key = f'{a}:{k}:{t}'
    with engine.begin() as c:
        if k=='finish':
            check(c.execute(update(records).where(r.owner==a,r.id==t,r.kind=='goal').values(status='done')).rowcount)
            return {'ok': True}
        if k in ('accept','decline','withdraw','remove'):
            item = c.execute(select(records).where(r.id==t)).mappings().first()
            check(item)
            if k == 'remove':
                check(item['owner']==a and item['kind'] in ('goal','cover','portrait','map','league','schedule','shortlist','block','save','club'))
                if item['kind']=='map':
                    c.execute(delete(records).where(r.owner==a,r.kind=='league'))
                c.execute(delete(records).where(r.id==t))
            else:
                check(item['kind'] in ('duel','offer') and allowed(c,item['owner'],item['target']))
                check(a == item['owner' if k=='withdraw' else 'target'])
                state = dict(accept='accepted', decline='declined', withdraw='withdrawn')[k]
                check(c.execute(update(records).where(r.id==t, r.status=='pending').values(status=state)).rowcount)
            return {'ok': True}
        if k in ('shortlist','block','report','duel','offer'):
            peer = member(c,t)
            check(a != t and peer and allowed(c,a,t))
            if k=='shortlist':
                check(u['role'] in ('scout','academy') and peer.role=='athlete')
            if k=='block':
                c.execute(delete(events).where(pair(a,t),events.c.kind.in_(['request','connected','follow','endorse'])))
                c.execute(delete(records).where(r.kind.in_(['offer','duel','shortlist']), or_(
                    (r.owner==a)&(r.target==t),(r.owner==t)&(r.target==a))))
            if k=='report':
                check(body,'Give a reason.',422)
                key = None
            if k=='duel':
                check(u['role']==peer.role=='athlete' and connected(c,a,t))
                check(body in ('days','clips'),'Unknown challenge.',422)
                body = str(week()) + ' ' + body
                key = ':'.join(['duel',*sorted((a,t)),body])
            if k=='offer':
                check(u['role']=='sponsor' and peer.role=='athlete' and body)
                key = None
        elif k in ('save','schedule'):
            post = c.execute(select(posts.c.author,posts.c.kind).where(posts.c.id==t,recent(posts))).first()
            check(post and member(c,post.author) and allowed(c,a,post.author))
            if k=='schedule':
                check(post.author==a and post.kind=='Tournament' and body)
                key = None
        elif k=='club':
            check(t in SPORTS,'Invalid sport.',422)
        elif k in ('map','league','goal'):
            check(not t)
            if k=='map':
                check(body and len(body)<=80,'Choose your state.',422)
            else:
                check(u['role']=='athlete')
                if k=='goal':
                    check(body,'Describe a milestone.',422)
                    key = None
                else:
                    check(c.scalar(select(r.id).where(r.owner==a,r.kind=='map')), 'Choose your state first.',422)
        else:
            raise HTTPException(422,'Unknown activity.')
        if k=='map':
            c.execute(delete(records).where(r.unique_key==key))
        try:
            put(c,a,k,t,body,key,status='pending' if k in ('duel','offer','report') else 'active')
        except IntegrityError:
            raise HTTPException(409,'Already added.')
    return {'ok': True}


@router.post('/image/{kind}')
def image(kind: str, file: UploadFile=File(...), peer: str=Form(''), u=Depends(require_member)):
    check(kind in ('portrait','cover','attachment'))
    data = read_photo(file)
    a = u['id']
    with engine.begin() as c:
        if kind=='attachment':
            check(connected(c,a,peer))
            rid = put(c,a,kind,peer,image=data)
            notify(c,a,peer,'message',body='Photo',key='attachment:'+rid)
        else:
            c.execute(delete(records).where(r.owner==a,r.kind==kind))
            rid = put(c,a,kind,image=data,key=a+':'+kind)
    return {'id':rid}


@router.get('/image/{rid}')
def view_image(rid: str, u=Depends(require_member)):
    a = u['id']
    with engine.connect() as c:
        item = c.execute(select(records).where(r.id==rid,r.image.is_not(None))).mappings().first()
        check(item and member(c,item['owner']) and allowed(c,a,item['owner']))
        if item['kind']=='attachment':
            check(a in (item['owner'],item['target']) and connected(c,item['owner'],item['target']))
        return Response(item['image'],media_type='image/jpeg')


@router.put('/presence/{peer}')
def presence(peer: str, typing: bool=False, u=Depends(require_member)):
    a = u['id']
    with engine.begin() as c:
        check(connected(c,a,peer))
        for kind,target in [('presence',''),('read',peer),('typing',peer)]:
            key = f'{a}:{kind}:{target}'
            if kind=='typing' and not typing:
                c.execute(delete(records).where(r.unique_key==key))
            elif not c.execute(update(records).where(r.unique_key==key).values(stamp=time.time())).rowcount:
                put(c,a,kind,target,key=key)
        times = dict(c.execute(select(r.kind,r.stamp).where(r.owner==peer,
            or_(r.kind=='presence',(r.target==a)&r.kind.in_(['read','typing'])))).all())
        now = time.time()
        return {'online':now-times.get('presence',0)<10,'typing':now-times.get('typing',0)<4,'read':times.get('read',0)}


@router.get('/qr')
def qr(request: Request, u=Depends(require_member)):
    link = str(request.base_url) + '?passport=' + u['id']
    if len(link)>320:
        raise HTTPException(422,'Passport URL is too long.')
    detector=cv2.QRCodeDetector()
    for correction in (cv2.QRCodeEncoder_CORRECT_LEVEL_M, cv2.QRCodeEncoder_CORRECT_LEVEL_L,
                       cv2.QRCodeEncoder_CORRECT_LEVEL_Q):
        params=cv2.QRCodeEncoder_Params()
        params.correction_level=correction
        grid=cv2.QRCodeEncoder_create(params).encode(link)
        grid=cv2.copyMakeBorder(grid,4,4,4,4,cv2.BORDER_CONSTANT,value=255)
        for scale in (8,6,10):
            code=cv2.resize(grid,None,fx=scale,fy=scale,interpolation=cv2.INTER_NEAREST)
            if detector.detectAndDecode(code)[0]==link:
                return Response(cv2.imencode('.png',code)[1].tobytes(),media_type='image/png')
    raise HTTPException(503,'Could not verify QR. Copy the passport link instead.')


@router.get('/reports')
def reports(u=Depends(auth)):
    check(u['role']=='admin')
    with engine.connect() as c:
        return [dict(row, suspended=bool(c.scalar(select(r.id).where(r.kind=='suspend',r.target==row.target))))
                for row in c.execute(select(r.id,r.target,r.body,r.status,users.c.name).join_from(
                    records, users, users.c.id==r.target).where(r.kind=='report')).mappings()]


@router.put('/reports/{rid}')
def moderate(rid: str, decision: str, u=Depends(auth)):
    check(u['role']=='admin' and decision in ('dismiss','suspend','restore'))
    with engine.begin() as c:
        target=c.scalar(select(r.target).where(r.kind=='report', r.id==rid))
        check(target)
        c.execute(update(records).where(r.id==rid).values(status=decision))
        if decision!='dismiss':
            c.execute(delete(records).where(r.target==target,r.kind=='suspend'))
            if decision=='suspend':
                put(c,u['id'],'suspend',target,key='suspend:'+target)
    return {'ok':True}


@router.get('/unread')
def unread(u=Depends(auth)):
    from .network import directory, eligible, members
    a=u['id']
    with engine.connect() as c:
        account=member(c,a)
        if not account:
            return {'count':0}
        audience=select(users.c.id).select_from(directory).where(
            eligible(),members.c.active,users.c.id.not_in(excluded(a)))
        visible=select(posts.c.id).where(recent(posts),posts.c.author.in_(audience))
        peers=select(events.c.actor).where(events.c.kind=='connected',events.c.recipient==a).union(
            select(events.c.recipient).where(events.c.kind=='connected',events.c.actor==a))
        alerts=c.scalar(select(func.count()).select_from(events).where(
            events.c.recipient==a, events.c.actor!=a, events.c.created>account.seen, events.c.actor.in_(audience),
            or_(events.c.kind!='message',events.c.actor.in_(peers)),
            or_(events.c.post.is_(None),events.c.post.in_(visible))))
        pending=c.scalar(select(func.count()).select_from(records).where(
            r.target==a,r.kind.in_(['duel','offer']),r.status=='pending',r.owner.in_(audience)))
        return {'count':alerts+pending}
