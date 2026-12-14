import os
import tempfile
import uuid
from pathlib import Path

os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="network-test-")
os.environ.pop("DATABASE_URL", None)
import numpy as np
import cv2
from fastapi.testclient import TestClient
from sqlalchemy import update, insert
from app.main import app
from app.db import engine, users, videos, DATA

H = {"X-Podium-Request": "1"}
N = "/api/network"


def account(role="athlete", verified=False):
    client = TestClient(app, headers=H)
    result = client.post("/api/register", json=dict(name="Test Player", email=f"{uuid.uuid4()}@example.org",
        password="example-test-pass", role=role, sport="Football", region="Delhi", adult=True, consent=True))
    assert result.is_success, result.text
    who = result.json()["id"]
    if verified:
        with engine.begin() as c:
            c.execute(update(users).where(users.c.id == who).values(verified=True))
    return client, who


def join(client):
    assert client.put(N + "/membership?active=true").is_success


def act(client, kind, target, text=""):
    return client.post(N + "/actions", json=dict(kind=kind, target=target, body=text))


def publish(client, kind="Update", **kw):
    return client.post(N + "/posts", data=dict(kind=kind, sport="Football", body="Training today", **kw))


def test_network_connections_and_visibility():
    with TestClient(app):
        a, aid = account()
        b, bid = account()
        outsider, _ = account()
        guardian, _ = account("guardian")
        assert guardian.put(N + "/membership?active=true").status_code == 403
        assert publish(outsider).status_code == 403
        join(a)
        join(b)
        join(outsider)
        assert act(a, "message", bid, "hello").status_code == 403
        assert act(a, "request", bid).is_success
        assert act(a, "accept", bid).status_code == 403
        assert act(b, "accept", aid).is_success
        assert act(a, "message", bid, "private content").is_success
        assert "private content" in b.get(N + "/messages/" + aid).text
        assert "private content" not in outsider.get(N).text
        assert outsider.get(N + "/messages/" + aid).status_code == 403
        assert act(b, "follow", aid).is_success
        payload = cv2.imencode(".png", np.zeros((10,10,3), np.uint8))[1].tobytes()
        p = a.post(N + "/posts", data=dict(kind="Update", sport="Football", body="Training", consent=True),
                   files={"photo": ("a.png", payload, "image/png")}).json()["id"]
        for kind in ("like", "comment", "repost"):
            assert act(b, kind, p, "Nice work").is_success
        assert b.get(N + "/media/" + p).status_code == 200
        assert b.delete(N + "/posts/" + p).status_code == 403
        assert a.put(N + "/membership?active=false").is_success
        assert aid not in b.get(N).json()["people"]
        assert b.get(N + "/media/" + p).status_code == 404
        assert b.get(N + "/messages/" + aid).status_code == 403
        join(a)
        assert a.delete(N + "/posts/" + p).is_success
        assert act(a, "disconnect", bid).is_success
        assert act(a, "message", bid, "hello").status_code == 403


def test_network_pro_and_media_permissions():
    with TestClient(app):
        a, aid = account()
        c, cid = account("coach", True)
        sponsor, _ = account("sponsor")
        assert sponsor.put(N + "/membership?active=true").status_code == 403
        join(a)
        join(c)
        assert publish(a, "Trial").status_code == 403
        opportunity = publish(c, "Scholarship").json()["id"]
        assert act(a, "apply", opportunity).is_success
        assert act(a, "request", cid).is_success
        assert act(c, "accept", aid).is_success
        assert act(c, "endorse", aid, "Dribbling").is_success
        award = publish(a, "Medal").json()["id"]
        assert c.put(N + "/awards/" + award + "?verified=true").status_code == 403
        admin, uid = account()
        with engine.begin() as db:
            db.execute(update(users).where(users.c.id == uid).values(role="admin"))
            vid = str(uuid.uuid4())
            db.execute(insert(videos).values(id=vid, owner=aid, sport="Football", status="complete",
                       path=vid+".mp4", title="Football", created=1))
        assert award in admin.get(N + "/awards").text
        assert admin.put(N + "/awards/" + award + "?verified=true").is_success
        assert publish(c, video=vid, consent=True).status_code == 422
        assert publish(a, video=vid).status_code == 422
        p = publish(a, video=vid, consent=True).json()["id"]
        assert p in c.get(N).text
        assert a.put("/api/videos/"+vid+"/share", json={"shared":False}).is_success
        assert p not in c.get(N).text
        with engine.begin() as db:
            db.execute(update(users).where(users.c.id == cid).values(verified=False))
        assert c.get(N).status_code == 403
        assert cid not in a.get(N).json()["people"]

def activity(client, kind, target="", body=""):
    return client.post(N+"/activity", json=dict(kind=kind,target=target,body=body))


def test_clubs_stories_ranking_and_privacy():
    from app.network import posts
    import time
    with TestClient(app):
        a, aid = account()
        b, bid = account()
        sponsor, sid = account('sponsor', True)
        for client in (a, b, sponsor):
            join(client)
        assert activity(a, 'map', body='Delhi').is_success
        assert activity(a, 'league').is_success
        assert activity(a, 'club', 'Football').is_success
        assert activity(a, 'goal', body='Private milestone').is_success
        assert 'Private milestone' not in b.get(N).text
        assert activity(a, 'offer', bid, 'Equipment').status_code == 403
        assert activity(sponsor, 'offer', aid, 'Equipment').is_success
        assert 'Equipment' not in b.get(N).text
        assert a.get(N+'/unread').json()['count'] >= 1
        assert act(a,'request',bid).is_success
        assert act(b,'accept',aid).is_success
        assert activity(a,'duel',bid,'days').is_success
        challenge = next(x for x in b.get(N).json()['arena']['items'] if x['kind']=='duel')
        assert not activity(a,'accept',challenge['id']).is_success
        assert activity(b,'accept',challenge['id']).is_success
        assert b.put(N+'/presence/'+aid+'?typing=true').is_success
        assert a.put(N+'/presence/'+bid).json()['typing']
        payload = cv2.imencode('.png', np.zeros((10,10,3),np.uint8))[1].tobytes()
        photo = a.post(N+'/image/attachment',data={'peer':bid},files={'file':('a.png',payload,'image/png')})
        assert photo.is_success
        url = N+'/image/'+photo.json()['id']
        assert b.get(url).is_success and sponsor.get(url).status_code==403
        png = a.get(N+'/qr')
        assert png.is_success
        code = cv2.imdecode(np.frombuffer(png.content, np.uint8),cv2.IMREAD_GRAYSCALE)
        assert cv2.QRCodeDetector().detectAndDecode(code)[0].endswith('?passport='+aid)
        story=publish(a,'Story').json()['id']
        assert activity(b,'save',story).is_success
        assert story in b.get(N).text
        with engine.begin() as c:
            c.execute(update(posts).where(posts.c.id==story).values(created=time.time()-90000))
        assert story not in b.get(N).text
        assert not act(b,'like',story).is_success
        assert activity(b,'report',aid,'Test report').is_success
        assert activity(b,'block',aid).is_success
        assert aid not in b.get(N).json()['people']
        assert bid not in a.get(N).json()['people']
        assert not a.get(N+'/messages/'+bid).is_success
        assert not b.get(url).is_success
        assert not act(a,'request',bid).is_success
        admin, admin_id = account()
        with engine.begin() as c:
            c.execute(update(users).where(users.c.id==admin_id).values(role='admin'))
        report=next(r for r in admin.get(N+'/reports').json() if r['target']==aid)
        assert admin.put(N+'/reports/'+report['id']+'?decision=suspend').is_success
        assert a.get(N).status_code==403
        assert admin.put(N+'/reports/'+report['id']+'?decision=restore').is_success
        assert a.get(N).is_success
