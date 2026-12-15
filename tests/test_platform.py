import os, tempfile, time, uuid, pathlib
os.environ['DATA_DIR']=tempfile.mkdtemp(prefix='podium-test-')
os.environ.pop('DATABASE_URL',None)
os.environ['POSE_MODEL']=str(pathlib.Path(os.environ['DATA_DIR'])/'missing.task')
import cv2
import numpy as np
import pytest
from datetime import timedelta
from types import SimpleNamespace
from fastapi.testclient import TestClient
from sqlalchemy import insert, select, update
from app.main import app
from app.db import users,engine,DATA,videos
from app.security import hash_password
from app.analysis import angle,SPORTS,analyze
from app.biomechanics import extract_joints, summarize
from app.training import today
from app.technique import PLAYBOOKS, POINT_INDEX, PoseTracks, find_moments
H={'X-Podium-Request':'1'}
PW='Test-only-password-123'

def video(path, width=256,height=144):
    out=cv2.VideoWriter(str(path),cv2.VideoWriter_fourcc(*'mp4v'),15,(width,height)); assert out.isOpened()
    for i in range(30):
        frame=np.zeros((height,width,3),np.uint8);cv2.rectangle(frame,(i*2,25),(i*2+30,90),(200,200,200),-1);out.write(frame)
    out.release();return path

def register(c,name,role='athlete',sport='Boxing',adult=True):
    return c.post('/api/register',headers=H,json={'name':name,'email':name+'@example.com','password':PW,'role':role,'sport':sport,'region':'Rural UP','adult':adult,'consent':True})

def login(c,name): return c.post('/api/login',headers=H,json={'email':name+'@example.com','password':PW})
def wait(c,id):
    for _ in range(100):
        r=c.get('/api/videos/'+id).json()
        if r['status'] in ('complete','failed'):return r
        time.sleep(.1)
    pytest.fail('Worker did not finish')

def test_angles():
    assert angle(np.array([1,0]),np.array([0,0]),np.array([0,1]))==90
    assert angle(np.array([0,0]),np.array([0,0]),np.array([0,1])) is None

def test_all_sports_real_video():
    p=video(DATA/'144p.mp4')
    for sport in SPORTS:
        r=analyze(p,sport);assert r['sport']==sport and r['sampled_frames']>=5
        assert r['metrics'][0]['value']=='256 × 144';assert r['metrics'][4]['value']>0
        assert r['metrics'][5]['value'] is None and not r['pose_enabled']
        assert 'No calibrated accuracy' in r['validation']
        assert r['technique']['playbook']['action'] == PLAYBOOKS[sport].action
        assert r['technique']['tracks'] == []

def test_invalid_clip():
    p=DATA/'invalid.mp4';p.write_bytes(b'not a video')
    with pytest.raises(ValueError):analyze(p,'Boxing')

def test_e2e():
    with TestClient(app) as a:
        assert a.get('/').status_code==200 and a.get('/api/health').json()['sports']==7
        assert a.get('/api/me').status_code==401
        assert a.post('/api/login',json={}).status_code==403
        assert register(a,'minor',adult=False).status_code==422
        ar=register(a,'athlete');assert ar.status_code==200,ar.text;aid=ar.json()['id']
        assert register(a,'athlete').status_code==409
        profile={'name':'Athlete','sport':'Boxing','region':'Rural UP','bio':'Solo drills','visible':True}
        assert a.put('/api/me',headers=H,json=profile).status_code==200
        p=video(DATA/'upload.mp4')
        with p.open('rb') as f:r=a.post('/api/videos',headers=H,files={'file':('clip.mp4',f,'video/mp4')},data={'sport':'Boxing','title':'Shadowboxing','consent':'true'})
        assert r.status_code==202,r.text;vid=r.json()['id'];res=wait(a,vid);assert res['status']=='complete',res
        assert a.get('/api/videos/'+vid+'/file').status_code==200
        assert a.put('/api/videos/'+vid+'/share',headers=H,json={'shared':True}).status_code==200
        # Second consenting athlete opts in, no video and no performance gate.
        assert register(a,'second').status_code==200; second=a.get('/api/me').json()['id']
        assert a.put('/api/me',headers=H,json=dict(profile,name='Second')).status_code==200
        assert register(a,'scout','scout').status_code==200;sid=a.get('/api/me').json()['id']
        assert a.get('/api/discover').status_code==403
        assert a.get('/api/videos/'+vid).status_code==403
        assert a.put('/api/admin/organizations/'+sid,headers=H,json={'verified':True}).status_code==403
        with engine.begin() as c:c.execute(insert(users).values(id=str(uuid.uuid4()),email='admin@example.com',password=hash_password(PW),name='Admin',role='admin',sport='Football',region='India',bio='',verified=True,visible=False,exposures=0,created=time.time()))
        assert login(a,'admin').status_code==200
        assert a.put('/api/admin/organizations/'+sid,headers=H,json={'verified':True}).status_code==200
        assert login(a,'scout').status_code==200
        found=a.get('/api/discover?sport=Boxing').json();assert {x['id'] for x in found}=={aid,second}
        assert all('email' not in x and 'password' not in x for x in found)
        assert a.get('/api/athletes/'+aid).json()['videos'][0]['id']==vid
        assert 'technique' in res['result']
        assert 'technique' not in a.get('/api/videos/'+vid).json()['result']
        assert a.post('/api/videos/'+vid+'/technique',headers=H).status_code==403
        assert a.post('/api/athletes/'+aid+'/view',headers=H).status_code==200
        assert a.get('/api/discover').json()[0]['id']==second
        r=a.post('/api/trials',headers=H,json={'athlete':aid,'title':'Official trial','details':'Training hall, date to be agreed'});assert r.status_code==201;r_id=r.json()['id']
        assert a.put('/api/trials/'+r_id,headers=H,json={'status':'accepted'}).status_code==422
        assert login(a,'athlete').status_code==200
        assert a.put('/api/trials/'+r_id,headers=H,json={'status':'accepted'}).status_code==200
        assert a.get('/api/trials').json()[0]['status']=='accepted'
        assert a.put('/api/videos/'+vid+'/share',headers=H,json={'shared':False}).status_code==200
        assert login(a,'scout').status_code==200
        assert a.get('/api/videos/'+vid+'/file').status_code==404
        assert login(a,'athlete').status_code==200
        assert a.post('/api/videos/'+vid+'/technique',headers=H).status_code==202
        assert wait(a,vid)['status']=='complete'
        assert a.delete('/api/videos/'+vid,headers=H).status_code==200
        assert a.get('/api/videos/'+vid).status_code==404
        assert a.post('/api/logout',headers=H).status_code==200
        assert a.get('/api/me').status_code==401


def test_technique_keeps_athlete_segments_separate_and_finds_a_lunge_candidate():
    def pose(center, stance):
        points = [SimpleNamespace(x=center, y=.5, visibility=0, presence=0) for _ in range(33)]
        for joint, x, y in [(11, center - .02, .28), (12, center + .02, .28),
                            (23, center - .02, .5), (24, center + .02, .5),
                            (27, center - stance, .78), (28, center + stance, .78)]:
            points[joint] = SimpleNamespace(x=x, y=y, visibility=1, presence=1)
        return points

    tracker = PoseTracks(640, 360, 2)
    for i, stance in enumerate([.03, .04, .055, .15, .06, .04, .03]):
        detections = [pose(.25, stance), pose(.72, .03)]
        tracker.add(i * 2, detections if i % 2 else detections[::-1])
    tracker.add(14, [])
    for frame in (16, 18, 20, 22):
        tracker.add(frame, [pose(.25, .03)])

    tracks = tracker.report('Badminton', 20)['tracks']
    assert len(tracks) == 3
    assert tracks[0]['moments'] == []
    assert tracks[1]['moments'] == [{'frame': 6, 'wrist': None}]
    assert tracks[1]['frames'][3][1][POINT_INDEX[27]] == [.1, .78]
    assert tracks[2]['frames'][0][0] == 16
    assert find_moments(PLAYBOOKS['Tennis'], tracks[1]['frames'], 20, 16 / 9) == []


def test_biomechanics_keeps_image_and_estimated_angles_separate():
    def point(x, y, z=0, visibility=1):
        return SimpleNamespace(x=x, y=y, z=z, visibility=visibility, presence=1)

    image = [point(0, 0, visibility=0)] * 33
    image[23], image[25], image[27] = point(.8, .5), point(.5, .5), point(.5, .8)
    world = list(image)
    world[27] = point(.8, .8, .3)
    projected, estimated = extract_joints(image, world, 640, 360)
    assert projected == {'left_knee': 90.0}
    assert estimated['left_knee'] == pytest.approx(54.7)

    samples = [
        {'t': index * .2, 'left_knee': value, 'right_knee': 75}
        for index, value in enumerate([90, 93, None, 140, 143, 146, 149])
    ]
    report = summarize(samples, [estimated] * len(samples), 'Athletics', .2)
    assert report['joints']['left_knee']['median'] == 141.5
    assert report['joints']['left_knee']['coverage_pct'] == 85.7
    assert report['joints']['left_knee']['estimated_3d']['median'] == 54.7
    assert report['paired']['knee']['samples'] == 6
    assert report['review_moments'] == []
    samples[-1]['left_knee'] = 170
    moment = summarize(samples, [estimated] * len(samples), 'Athletics', .2)['review_moments'][0]
    assert moment == {'seconds': pytest.approx(1.2), 'joint': 'left_knee', 'change_degrees': 24}


def test_training_endurance_coaching_and_olympic_comparison():
    with TestClient(app) as client:
        assert register(client, 'training-athlete', sport='Athletics').status_code == 200
        day = today().isoformat()
        prior = (today() - timedelta(days=7)).isoformat()
        run = {'day': day, 'sport': 'Athletics', 'activity': 'running', 'seconds': 1200, 'distance_m': 4000, 'rpe': 4}
        entry = client.post('/api/training/sessions', headers=H, json=run)
        assert entry.status_code == 201
        assert client.post('/api/training/sessions', headers=H, json=dict(run, seconds=600, distance_m=None)).status_code == 201
        assert client.post('/api/training/sessions', headers=H, json=dict(run, day=prior, seconds=900, distance_m=2000)).status_code == 201
        assert client.post('/api/training/sessions', headers=H, json=dict(run, activity='practice')).status_code == 422
        assert client.put('/api/training/goal', headers=H, json={'goal': 'endurance'}).status_code == 200
        data = client.get('/api/training').json()
        assert data['coach']['focus'] == 'review_pace'
        assert data['endurance']['recent']['running'] == {
            'sessions': 2, 'measured_sessions': 1, 'minutes': 30,
            'distance_m': 4000, 'pace_seconds_per_km': 300,
        }
        assert data['endurance']['previous']['running']['pace_seconds_per_km'] == 450
        assert data['weekly_load'] == 120 and data['prior_load'] == 60
        assert len(data['daily_load']) == 28
        checkin = {'day': day, 'soreness': 3, 'pain': True, 'restricted': False}
        assert client.put('/api/training/recovery', headers=H, json=checkin).status_code == 200
        assert client.get('/api/training').json()['coach']['focus'] == 'health_hold'
        assert client.put('/api/training/recovery', headers=H, json=dict(checkin, restricted=True)).status_code == 200
        assert len(client.get('/api/training').json()['recovery']) == 1
        assert client.delete('/api/training/recovery/' + day, headers=H).status_code == 200
        assert client.get('/api/training').json()['coach']['focus'] == 'review_pace'
        assert len(client.get('/api/benchmarks').json()) == 6
        comparison = client.post('/api/benchmarks/compare', headers=H, json={
            'category': 'women', 'metres': 1500, 'result_seconds': 240, 'mark': 'bronze',
        }).json()
        assert comparison['reference_seconds'] == 232.61
        assert comparison['difference_seconds'] == 7.39
        assert comparison['source'].startswith('https://worldathletics.org/')
        assert register(client, 'separate-athlete').status_code == 200
        assert client.get('/api/training').json()['sessions'] == []
        assert client.delete('/api/training/sessions/' + entry.json()['id'], headers=H).status_code == 404


def test_dynamic_athlete_profiles_preserve_sports_and_persist():
    with TestClient(app) as client:
        assert register(client, 'profile-athlete', sport='Football').status_code == 200
        schemas = client.get('/api/athlete/schemas').json()
        assert set(schemas['sports']) == {'Football','Tennis','Boxing','Athletics','Weightlifting','Badminton','Wrestling'}
        profile = {
            'name': 'Profile Athlete', 'sport': 'Football', 'region': 'Lucknow',
            'bio': 'School football player', 'visible': True,
            'date_of_birth': '2000-06-15', 'gender': 'Male', 'state': 'Uttar Pradesh',
            'district': 'Lucknow', 'height_cm': 178, 'weight_kg': 72,
            'experience': '1–2 years', 'competition_level': 'School',
            'sport_profiles': {'Football': {
                'primary_position': 'Central Midfielder (CM)', 'preferred_foot': 'Right',
                'playing_style': 'Balanced', 'playing_format': '11v11',
            }},
        }
        response = client.put('/api/me', headers=H, json=profile)
        assert response.status_code == 200, response.text
        assert response.json()['profile_completed'] is True
        assert response.json()['sport_profile']['primary_position'] == 'Central Midfielder (CM)'

        profile['sport'] = 'Athletics'
        profile['sport_profiles']['Athletics'] = {
            'discipline': 'Sprints', 'event': '100m',
            'personal_best': '11.20 s', 'dominant_limb': 'Right',
        }
        switched = client.put('/api/me', headers=H, json=profile)
        assert switched.status_code == 200, switched.text
        saved = client.get('/api/me').json()
        assert saved['sport'] == 'Athletics'
        assert saved['sport_profile']['event'] == '100m'
        assert saved['sport_profiles']['Football']['preferred_foot'] == 'Right'

def test_guardian_verification_consent_and_withdrawal():
    with TestClient(app) as client:
        response = register(client, 'guardian', 'guardian')
        assert response.status_code == 200
        guardian_id = response.json()['id']
        version = client.get('/api/guardian').json()['consent_version']
        consent = {'grant': True, 'version': version}
        review = {'verified': True, 'reference': 'case-123'}
        assert client.get('/api/videos').status_code == 403
        assert client.get('/api/training').status_code == 403
        assert client.put('/api/guardian/consent', headers=H, json=consent).status_code == 403
        assert client.put('/api/admin/guardians/' + guardian_id, headers=H, json=review).status_code == 403

        with engine.begin() as connection:
            connection.execute(insert(users).values(
                id=str(uuid.uuid4()), email='guardian-admin@example.com', password=hash_password(PW),
                name='Guardian admin', role='admin', sport='Football', region='India', bio='',
                verified=True, visible=False, exposures=0, created=time.time(),
            ))
        assert login(client, 'guardian-admin').status_code == 200
        assert client.get('/api/admin/guardians').json()[0]['verification'] == 'pending'
        assert client.put('/api/admin/guardians/' + guardian_id, headers=H, json=review).status_code == 200
        assert login(client, 'guardian').status_code == 200
        assert client.get('/api/training').status_code == 403
        assert client.put('/api/guardian/consent', headers=H, json=dict(consent, version='old')).status_code == 409
        for _ in range(2):
            assert client.put('/api/guardian/consent', headers=H, json=consent).json()['active']
        assert client.get('/api/benchmarks').status_code == 403
        assert client.get('/api/trials').status_code == 403

        day = today().isoformat()
        assert client.put('/api/training/recovery', headers=H, json={
            'day': day, 'soreness': 0, 'pain': False, 'restricted': False,
        }).status_code == 200
        upload = {'sport': 'Boxing', 'title': 'Solo drill', 'consent': 'true'}
        clip = video(DATA / 'guardian-upload.mp4').read_bytes()
        files = {'file': ('clip.mp4', clip, 'video/mp4')}
        assert client.post('/api/videos', headers=H, files=files, data=upload).status_code == 422
        recording = client.post('/api/videos', headers=H, files=files, data=dict(upload, youth_solo='true'))
        assert recording.status_code == 202
        video_id = recording.json()['id']
        assert wait(client, video_id)['status'] == 'complete'
        with engine.connect() as connection:
            private_file = DATA / 'videos' / connection.execute(
                select(videos.c.path).where(videos.c.id == video_id),
            ).scalar_one()
        assert private_file.exists()
        assert client.put('/api/videos/' + video_id + '/share', headers=H, json={'shared': True}).status_code == 403
        assert register(client, 'guardian-scout', 'scout').status_code == 200
        with engine.begin() as connection:
            connection.execute(update(users).where(users.c.email == 'guardian-scout@example.com').values(verified=True))
        assert guardian_id not in {profile['id'] for profile in client.get('/api/discover').json()}
        assert client.get('/api/videos/' + video_id + '/file').status_code == 404
        assert client.post('/api/trials', headers=H, json={
            'athlete': guardian_id, 'title': 'Trial', 'details': 'Venue and invitation details',
        }).status_code == 404

        assert login(client, 'guardian').status_code == 200
        result = client.put('/api/guardian/consent', headers=H, json=dict(consent, grant=False)).json()
        assert not result['active']
        assert [entry['action'] for entry in result['history']] == [
            'consent_withdrawn', 'consent_granted', 'verified', 'requested',
        ]
        assert not private_file.exists()
        assert client.get('/api/training').status_code == 403
        assert client.put('/api/guardian/consent', headers=H, json=consent).json()['active']
        assert client.get('/api/training').json()['recovery'] == []
        assert client.get('/api/videos').json() == []
        assert client.put('/api/training/goal', headers=H, json={'goal': 'endurance'}).status_code == 200
        assert login(client, 'guardian-admin').status_code == 200
        assert client.put('/api/admin/guardians/' + guardian_id, headers=H,
                          json=dict(review, verified=False)).json()['verification'] == 'suspended'
        assert client.put('/api/admin/guardians/' + guardian_id, headers=H, json=review).status_code == 200
        assert login(client, 'guardian').status_code == 200
        assert not client.get('/api/guardian').json()['active']
        assert client.put('/api/guardian/consent', headers=H, json=consent).json()['active']
        assert client.get('/api/training').json()['goal'] == 'technique'


def test_discovery_filters_before_limit():
    from sqlalchemy import event
    from app.db import athlete_profiles
    region = str(uuid.uuid4())
    with TestClient(app) as client:
        assert register(client,'audit-scout','scout').is_success
        rows = [dict(id=str(uuid.uuid4()), email=f'{i}-{region}@example.com',
                     password='unused', name=f'Player {i}', role='athlete', sport='Boxing',
                     region=region, visible=True, created=time.time()+i) for i in range(22)]
        with engine.begin() as c:
            c.execute(update(users).where(users.c.email=='audit-scout@example.com').values(verified=True))
            c.execute(insert(users), rows)
            c.execute(insert(athlete_profiles).values(owner=rows[-1]['id'],district='Target',
                                                     height_cm=180,updated=time.time()))
        queries = []
        def capture(conn,cursor,statement,*args):
            if 'athlete_profiles' in statement:
                queries.append(statement)
        event.listen(engine,'before_cursor_execute',capture)
        try:
            result=client.get('/api/discover',params=dict(region=region,district='Target'))
            assert [r['id'] for r in result.json()] == [rows[-1]['id']]
            assert len(queries)==1
        finally:
            event.remove(engine,'before_cursor_execute',capture)
        assert len(client.get('/api/discover',params=dict(region=region)).json())==20
        for invalid in [dict(height='190-100'),dict(age_group='unknown')]:
            assert client.get('/api/discover',params=invalid).status_code==422


def test_profile_validation_and_summary_query():
    from sqlalchemy import event
    with TestClient(app) as client:
        registered=register(client,'audit-profile').json()
        assert registered == client.get('/api/me').json()
        image=cv2.imencode('.png',np.zeros((16,16,3),np.uint8))[1].tobytes()
        for data,status in [(b'bad photo',415),(image,200)]:
            response=client.post('/api/me/photo',headers=H,files={'file':('user.png',data,'image/png')})
            assert response.status_code==status
        assert client.get('/api/me/photo').content==image
        base=dict(name='Player',sport='Athletics',region='Delhi')
        for sports in [{'Athletics': []}, {'Athletics': {'discipline': ['Sprints']}}]:
            assert client.put('/api/me',headers=H,json=dict(base,sport_profiles=sports)).status_code==422
        queries=[]
        def capture(conn,cursor,statement,*args):
            if 'FROM videos' in statement and 'videos.owner' in statement:
                queries.append(statement)
        event.listen(engine,'before_cursor_execute',capture)
        try:
            assert client.get('/api/videos').json()==[]
            assert queries and all('videos.result' not in q for q in queries)
        finally:
            event.remove(engine,'before_cursor_execute',capture)


def test_interrupted_worker_releases_only_own_job(monkeypatch):
    import threading
    from app import main
    from app.db import init
    init()
    owner=str(uuid.uuid4())
    job=dict(id=str(uuid.uuid4()),owner=owner,title='Shutdown',path=owner+'.mp4',
             sport='Boxing',created=time.time(),started=100.,status='processing',result=None)
    with engine.begin() as c:
        c.execute(insert(users).values(id=owner,name='Test',email=owner+'@example.com',
            password='unused',sport='Boxing',region='Delhi',role='athlete',created=time.time()))
        c.execute(insert(videos).values(**job))
    stop=threading.Event()
    def interrupt(*args):
        stop.set()
        raise InterruptedError
    monkeypatch.setattr(main,'prepare_video',interrupt)
    try:
        for stamp,expected in [(99.,'processing'),(100.,'queued')]:
            main.process_video(dict(job,started=stamp),stop,solo_only=False)
            with engine.connect() as c:
                assert c.execute(select(videos.c.status).where(videos.c.id==job['id'])).scalar()==expected
    finally:
        with engine.begin() as c:
            c.execute(videos.delete().where(videos.c.id==job['id']))
            c.execute(users.delete().where(users.c.id==owner))
