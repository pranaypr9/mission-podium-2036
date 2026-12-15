import os, time, uuid, secrets, json, re, logging, threading
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request, Depends, HTTPException, UploadFile, File, Form, Query
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import select, insert, update, delete, func, or_
from sqlalchemy.exc import IntegrityError
from typing import Optional
from datetime import date
from .db import engine, init, users, sessions, videos, trials, views, guardian_accounts, discarded_videos, athlete_profiles, DATA
from .security import hash_password, check_password, token_hash, auth, public
from .athlete_profiles import (
    SPORT_SCHEMAS, ATHLETICS_EVENTS, EXPERIENCE_OPTIONS, COMPETITION_OPTIONS,
    age_from_birth, load_sport_profiles, validate_sport_profile,
)
from .analysis import SPORTS, analyze
from .media import VIDEO_TYPES, browser_copy, encode_review_clip, ffmpeg_binary, prepare_video, preparing_copy
from .coaching import playback_pose, review_moments
from .guardians import audit, guardian_access, participant, remove_discarded_files, router as guardian_router
from . import network, assistant
from .training import router as training_router
from .benchmarks import router as benchmark_router
log=logging.getLogger('podium'); FILES=DATA/'videos'; FILES.mkdir(exist_ok=True)
PROFILE_PHOTOS=DATA/'profile_photos'; PROFILE_PHOTOS.mkdir(exist_ok=True)
SECURE=os.getenv('SECURE_COOKIES','0')=='1'; MAX_BYTES=int(os.getenv('MAX_UPLOAD_MB','150'))*1024*1024

def uid(): return str(uuid.uuid4())
def row(table, id):
    with engine.connect() as c: return c.execute(select(table).where(table.c.id==id)).mappings().first()
def require(u,*roles):
    if u['role'] not in roles: raise HTTPException(403,'This action is not available for your role.')
def scout(u):
    require(u,'scout','academy')
    if not u['verified']: raise HTTPException(403,'An administrator must verify your organization first.')
def clean(s): return s.strip()
def with_membership(profile):
    with engine.connect() as c:
        profile['network_active'] = bool(network.member(c, profile['id']))
    return profile

def login_response(u):
    token=secrets.token_urlsafe(32)
    with engine.begin() as c:
        c.execute(delete(sessions).where(sessions.c.expires<time.time())); c.execute(insert(sessions).values(token=token_hash(token),user_id=u['id'],expires=time.time()+86400*7))
    res=JSONResponse(with_membership(complete_public_profile(u, include_private=True))); res.set_cookie('podium_session',token,httponly=True,secure=SECURE,samesite='strict',max_age=86400*7,path='/'); return res

def withdrawn(id):
    with engine.connect() as c:
        return c.execute(select(videos.c.id).where(videos.c.id == id)).scalar() is None


def processing_error(job, detail):
    return {'status': 'complete' if job['result'] else 'failed', 'error': detail}


def process_video(job, stop, *, solo_only):
    source = FILES / job['path']
    staging = preparing_copy(source)
    prepared = source
    job_id = job['id']

    def cancelled():
        return stop.is_set() or (solo_only and withdrawn(job_id))

    try:
        try:
            prepared = prepare_video(source, cancelled)
            result = analyze(prepared, job['sport'], cancelled=cancelled, solo_only=solo_only)
            result['analysis_variant'] = 'normalized' if prepared != source else 'source'
            values = {'status': 'complete', 'result': json.dumps(result, allow_nan=False), 'error': None}
        except ValueError as error:
            values = processing_error(job, str(error))
        except InterruptedError:
            return
        except Exception:
            log.exception('Analysis failed')
            values = processing_error(job, 'Analysis failed. Try a supported recording or contact the administrator.')
        if cancelled():
            return
        with engine.begin() as c:
            active = update(videos).where(videos.c.id == job_id, videos.c.status == 'processing', videos.c.started == job['started'])
            changed = c.execute(active.values(**values)).rowcount
            if changed and 'result' in values and prepared == staging:
                try:
                    staging.replace(browser_copy(source))
                except OSError:
                    log.exception('Could not publish the playback copy')
                    c.execute(update(videos).where(videos.c.id == job_id).values(
                        result=job['result'], **processing_error(job, 'Could not save the playback copy. Try processing this recording again.'),
                    ))
    finally:
        staging.unlink(missing_ok=True)
        if stop.is_set():
            # Release only this worker's unfinished claim after staging is gone.
            with engine.begin() as c:
                c.execute(update(videos).where(videos.c.id==job_id, videos.c.status=='processing',
                                               videos.c.started==job['started']).values(status='queued',started=None))

def worker(stop):
    while not stop.is_set():
        job=None
        try:
            remove_discarded_files()
            with engine.begin() as c:
                q=select(videos).where(videos.c.status=='queued').order_by(videos.c.created).limit(1)
                if engine.dialect.name=='postgresql': q=q.with_for_update(skip_locked=True)
                item=c.execute(q).mappings().first()
                started = time.time()
                if item and c.execute(update(videos).where(videos.c.id==item['id'],videos.c.status=='queued').values(status='processing',started=started)).rowcount:
                    job = dict(item, started=started)
                    role = c.execute(select(users.c.role).where(users.c.id == item['owner'])).scalar()
            if not job: stop.wait(.7); continue
            process_video(job, stop, solo_only=role == 'guardian')
        except Exception: log.exception('Worker failure'); stop.wait(2)

@asynccontextmanager
async def lifespan(app):
    init()
    # Single embedded worker for local launch. Production worker must run separately if scaled.
    if os.getenv('EMBEDDED_WORKER','1')=='1':
        with engine.begin() as c: c.execute(update(videos).where(videos.c.status=='processing').values(status='queued',started=None))
        stop=threading.Event(); t=threading.Thread(target=worker,args=(stop,),daemon=True); t.start()
    else: stop=None
    yield
    if stop: stop.set(); t.join(timeout=2)

app=FastAPI(title='Mission Podium 2036',version='0.4.1',lifespan=lifespan)
from .sport_endpoints import get_sport_config, get_movenet_model
app.add_api_route("/api/sport/{sport_id}/config", get_sport_config, methods=["GET"])
app.add_api_route("/api/model/movenet/{variant}", get_movenet_model, methods=["GET"])
app.include_router(assistant.router)
app.include_router(network.router)
app.include_router(network.arena.router)
app.include_router(guardian_router)
app.include_router(training_router)
app.include_router(benchmark_router)
@app.middleware('http')
async def protection(request,call_next):
    if request.method in ('POST','PUT','PATCH','DELETE') and request.headers.get('x-podium-request')!='1': return JSONResponse({'detail':'Missing request protection header.'},403)
    res=await call_next(request)
    res.headers['X-Content-Type-Options']='nosniff'; res.headers['X-Frame-Options']='DENY'; res.headers['Referrer-Policy']='no-referrer'; res.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    if request.url.path.startswith('/api/'): res.headers['Cache-Control']='no-store'
    elif request.url.path in ('/', '/cue-review.html', '/static/cue-review.html'):
        res.headers['Cache-Control']='no-cache'
    return res
class Register(BaseModel):
    name:str=Field(min_length=2,max_length=100); email:str=Field(min_length=3,max_length=254); password:str=Field(min_length=12,max_length=128); role:str; sport:str; region:str=Field(min_length=2,max_length=100); adult:bool; consent:bool
class Login(BaseModel):
    email:str=Field(max_length=254); password:str=Field(max_length=128)
    role: str | None = None
class Profile(BaseModel):
    name:str=Field(min_length=2,max_length=100)
    sport:str
    region:str=Field(min_length=2,max_length=100)
    bio:str=Field(default='',max_length=250)
    visible:bool=False
    date_of_birth:Optional[str]=None
    gender:Optional[str]=None
    state:Optional[str]=None
    district:Optional[str]=None
    height_cm:Optional[float]=None
    weight_kg:Optional[float]=None
    experience:Optional[str]=None
    competition_level:Optional[str]=None
    sport_profiles:Optional[dict[str,dict]]=None
class Share(BaseModel): shared:bool
class Trial(BaseModel): athlete:str; title:str=Field(min_length=3,max_length=150); details:str=Field(min_length=10,max_length=3000)
class Decision(BaseModel): status:str
class Verify(BaseModel): verified:bool

def profile_row(user_id):
    with engine.connect() as c:
        return c.execute(select(athlete_profiles).where(athlete_profiles.c.owner==user_id)).mappings().first()

def complete_public_profile(user, include_private=False):
    result = public(user)
    if user['role'] not in ('athlete', 'guardian'):
        return result
    return merge_profile(result, user, profile_row(user['id']), include_private)


def merge_profile(result, user, profile, include_private=False):
    if not profile:
        return result
    birth = profile['date_of_birth'] if include_private else None
    sports = load_sport_profiles(profile['sport_profiles'])
    sport_data = sports.get(user['sport'], {})
    result.update({
        'date_of_birth': birth,
        'age': age_from_birth(profile['date_of_birth']),
        'gender': profile['gender'],
        'state': profile['state'] or user['region'],
        'district': profile['district'],
        'height_cm': profile['height_cm'],
        'weight_kg': profile['weight_kg'],
        'experience': profile['experience'],
        'competition_level': profile['competition_level'],
        'profile_picture': profile['profile_picture'],
        'profile_completed': bool(profile['profile_completed']),
        'sport_profiles': sports if include_private else {user['sport']: sport_data},
        'sport_profile': sport_data,
    })
    if profile['bio']:
        result['bio'] = profile['bio']
    return result
@app.get('/api/health')
def health():
    with engine.connect() as c: c.execute(select(1)).scalar()
    return {'status':'ok','sports':len(SPORTS),'pose_model_present':Path(os.getenv('POSE_MODEL','models/pose_landmarker_lite.task')).is_file(),
            'browser_video_encoder_present': ffmpeg_binary() is not None}
@app.get('/api/sports')
def sports(): return [{'name':k,'mode':v[0],'guidance':v[1]} for k,v in SPORTS.items()]
@app.get('/api/athlete/schemas')
def athlete_schemas():
    return {
        'sports': SPORT_SCHEMAS,
        'athletics_events': ATHLETICS_EVENTS,
        'experience': EXPERIENCE_OPTIONS,
        'competition_level': COMPETITION_OPTIONS,
    }
@app.post('/api/register',status_code=201)
def register(b:Register):
    email=b.email.strip().lower()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email) or len(clean(b.name)) < 2 or len(clean(b.region)) < 2: raise HTTPException(422,'Enter valid name, email and region.')
    if b.role not in ('athlete','guardian',*network.PROS) or b.sport not in SPORTS: raise HTTPException(422,'Choose a supported role and sport.')
    if not b.adult or not b.consent: raise HTTPException(422,'An adult must register and consent to account processing.')
    u=dict(id=uid(),email=email,password=hash_password(b.password),name=clean(b.name),role=b.role,sport=b.sport,region=clean(b.region),bio='',verified=False,visible=False,exposures=0,created=time.time())
    try:
        with engine.begin() as c:
            c.execute(insert(users).values(**u))
            if b.role == 'athlete':
                c.execute(insert(athlete_profiles).values(
                    owner=u['id'], state=clean(b.region), district='', bio='', sport_profiles='{}',
                    profile_completed=False, updated=u['created'],
                ))
            if b.role == 'guardian':
                c.execute(insert(guardian_accounts).values(owner=u['id'], verification='pending', updated=u['created']))
                audit(c, u['id'], u['id'], 'requested')
    except IntegrityError: raise HTTPException(409,'Account already exists.')
    return login_response(u)
@app.post('/api/login')
def login(b:Login):
    with engine.connect() as c: u=c.execute(select(users).where(users.c.email==b.email.strip().lower())).mappings().first()
    if not u or not check_password(b.password,u['password']): raise HTTPException(401,'Invalid email or password.')
    if b.role is not None and b.role != u['role']:
        raise HTTPException(401, 'Select the role linked to this account.')
    return login_response(u)
@app.post('/api/logout')
def logout(request:Request):
    with engine.begin() as c: c.execute(delete(sessions).where(sessions.c.token==token_hash(request.cookies.get('podium_session',''))))
    res=JSONResponse({'ok':True}); res.delete_cookie('podium_session',path='/'); return res
@app.get('/api/me')
def me(u=Depends(auth)): return with_membership(complete_public_profile(u, include_private=True))
@app.put('/api/me')
def profile(b:Profile,u=Depends(auth)):
    if b.sport not in SPORTS or len(clean(b.name)) < 2 or len(clean(b.region)) < 2: raise HTTPException(422,'Invalid profile.')
    if u['role'] in network.PROS:
        with engine.begin() as c:
            c.execute(update(users).where(users.c.id==u['id']).values(
                name=clean(b.name), sport=b.sport, region=clean(b.region), bio=b.bio,
                verified=users.c.verified if clean(b.name)==u['name'] else False))
        return public(row(users,u['id']))
    if u['role'] not in ('athlete','guardian'): raise HTTPException(403,'Only athletes and guardians can update this profile.')
    if b.date_of_birth:
        try:
            dob=date.fromisoformat(b.date_of_birth)
            b.date_of_birth=dob.isoformat()
        except ValueError: raise HTTPException(422,'Enter a valid date of birth.')
        if dob >= date.today(): raise HTTPException(422,'Date of birth must be in the past.')
    if b.height_cm is not None and not 30 <= b.height_cm <= 250:
        raise HTTPException(422,'Enter a height between 30 and 250 cm.')
    if b.weight_kg is not None and not 20 <= b.weight_kg <= 300:
        raise HTTPException(422,'Enter a weight between 20 and 300 kg.')
    if b.experience is not None and b.experience not in EXPERIENCE_OPTIONS:
        raise HTTPException(422,'Choose a valid playing experience.')
    if b.competition_level is not None and b.competition_level not in COMPETITION_OPTIONS:
        raise HTTPException(422,'Choose a valid competition level.')
    existing=profile_row(u['id'])
    existing_sports=load_sport_profiles(existing['sport_profiles']) if existing else {}
    if b.sport_profiles:
        new_sports=dict(existing_sports)
        for sport,data in b.sport_profiles.items():
            if sport not in SPORTS: raise HTTPException(422,'Choose a supported sport.')
            try:
                new_sports[sport]=validate_sport_profile(sport,data)
            except ValueError as error: raise HTTPException(422,str(error))
    else:
        new_sports=existing_sports
    with engine.begin() as c:
        c.execute(update(users).where(users.c.id==u['id']).values(
            name=clean(b.name),sport=b.sport,region=clean(b.region),
            bio=b.bio if u['role']!='guardian' else '',
            visible=b.visible and u['role']=='athlete',
        ))
        values=dict(
            date_of_birth=b.date_of_birth or (existing['date_of_birth'] if existing else None),
            gender=b.gender or (existing['gender'] if existing else None),
            state=b.state or clean(b.region),
            district=b.district or (existing['district'] if existing else ''),
            height_cm=b.height_cm if b.height_cm is not None else (existing['height_cm'] if existing else None),
            weight_kg=b.weight_kg if b.weight_kg is not None else (existing['weight_kg'] if existing else None),
            experience=b.experience or (existing['experience'] if existing else None),
            competition_level=b.competition_level or (existing['competition_level'] if existing else None),
            bio=b.bio if u['role']!='guardian' else '',
            sport_profiles=json.dumps(new_sports,ensure_ascii=False),
            updated=time.time(),
        )
        values['profile_completed']=bool(
            values['date_of_birth'] and values['state'] and values['district']
            and values['height_cm'] and values['weight_kg']
            and values['experience'] and values['competition_level']
            and b.sport in new_sports
        )
        if existing:
            c.execute(update(athlete_profiles).where(athlete_profiles.c.owner==u['id']).values(**values))
        else:
            c.execute(insert(athlete_profiles).values(owner=u['id'],**values))
    return complete_public_profile(row(users,u['id']), include_private=True)

@app.post('/api/me/photo')
def upload_profile_photo(file:UploadFile=File(...),u=Depends(auth)):
    require(u,'athlete')
    ext=Path(file.filename or '').suffix.lower()
    if ext not in ('.jpg','.jpeg','.png','.webp'): raise HTTPException(415,'Upload a JPG, PNG or WebP profile picture.')
    content=file.file.read(5*1024*1024+1)
    if len(content)>5*1024*1024: raise HTTPException(413,'Profile pictures must be 5 MB or smaller.')
    if not content: raise HTTPException(422,'The profile picture is empty.')
    import cv2
    import numpy as np
    fmt = '.jpg' if ext == '.jpeg' else ext
    signatures = {'.jpg': b'\xff\xd8\xff', '.png': b'\x89PNG\r\n\x1a\n', '.webp': b'RIFF'}
    if not content.startswith(signatures[fmt]) or (fmt=='.webp' and content[8:12]!=b'WEBP'):
        raise HTTPException(415,'The picture format does not match its filename.')
    try:
        pixels=cv2.imdecode(np.frombuffer(content,np.uint8),cv2.IMREAD_UNCHANGED)
        if pixels is None: raise HTTPException(422,'Invalid profile picture.')
    except cv2.error:
        raise HTTPException(422,'Invalid profile picture.')
    filename=f"{u['id']}{ext}"
    destination=PROFILE_PHOTOS/filename
    destination.write_bytes(content)
    with engine.begin() as c:
        existing=c.execute(select(athlete_profiles.c.owner).where(athlete_profiles.c.owner==u['id'])).scalar()
        if existing:
            c.execute(update(athlete_profiles).where(athlete_profiles.c.owner==u['id']).values(profile_picture=filename,updated=time.time()))
        else:
            c.execute(insert(athlete_profiles).values(owner=u['id'],profile_picture=filename,bio='',sport_profiles='{}',profile_completed=False,updated=time.time()))
    file.file.close()
    return complete_public_profile(row(users,u['id']), include_private=True)

@app.get('/api/me/photo')
def get_profile_photo(u=Depends(auth)):
    require(u,'athlete')
    profile=profile_row(u['id'])
    filename=profile['profile_picture'] if profile else None
    if not filename:
        raise HTTPException(404,'Profile picture not found.')
    path=PROFILE_PHOTOS/filename
    if not path.is_file():
        raise HTTPException(404,'Profile picture not found.')
    return FileResponse(path)

@app.get('/api/athletes/{id}/photo')
def get_athlete_profile_photo(id:str,u=Depends(auth)):
    scout(u)
    athlete=row(users,id)
    if not athlete or athlete['role']!='athlete' or not athlete['visible']:
        raise HTTPException(404,'Profile picture not found.')
    profile=profile_row(id)
    filename=profile['profile_picture'] if profile else None
    if not filename:
        raise HTTPException(404,'Profile picture not found.')
    path=PROFILE_PHOTOS/filename
    if not path.is_file():
        raise HTTPException(404,'Profile picture not found.')
    return FileResponse(path)
VIDEO_FIELDS = ('id','sport','title','status','error','created','shared')
VIDEO_SUMMARY = tuple(videos.c[k] for k in VIDEO_FIELDS)


def video_public(v,include=False,*,owner=False):
    result={k:v[k] for k in VIDEO_FIELDS}
    if owner and include:
        with engine.connect() as c:
            result['network_posted'] = bool(c.scalar(select(network.posts.c.id).where(network.posts.c.video == v['id'])))
    if include and v['status']=='complete' and v['result']:
        result['result'] = json.loads(v['result'])
        if not owner:
            result['result'].pop('technique', None)
    return result
@app.post('/api/videos',status_code=202)
def upload(file:UploadFile=File(...),sport:str=Form(...),title:str=Form(...),consent:bool=Form(...),youth_solo:bool=Form(False),u=Depends(participant)):
    if sport not in SPORTS or not 1<=len(title.strip())<=150 or not consent: raise HTTPException(422,'Choose sport, title and confirm recording rights.')
    if u['role'] == 'guardian' and not youth_solo:
        raise HTTPException(422, 'Confirm the recording shows only the youth athlete in your care.')
    ext=Path(file.filename or '').suffix.lower()
    if ext not in VIDEO_TYPES: raise HTTPException(415,'Unsupported video extension.')
    id=uid(); filename=id+ext; dest=FILES/filename; n=0
    try:
        with dest.open('xb') as out:
            while chunk:=file.file.read(1024*1024):
                n+=len(chunk)
                if n>MAX_BYTES: raise HTTPException(413,'Video exceeds upload limit.')
                out.write(chunk)
        if not n: raise HTTPException(422,'Empty file.')
        with engine.begin() as c:
            guardian_access(u, c, write=True)
            c.execute(insert(videos).values(id=id,owner=u['id'],sport=sport,title=title.strip(),path=filename,status='queued',created=time.time(),shared=False))
    except Exception:
        dest.unlink(missing_ok=True); raise
    finally: file.file.close()
    return {'id':id,'status':'queued'}
@app.get('/api/videos')
def list_videos(u=Depends(participant)):
    posted = select(network.posts.c.id).where(network.posts.c.video == videos.c.id).exists()
    query = select(*VIDEO_SUMMARY, posted.label('network_posted')).where(
        videos.c.owner == u['id']).order_by(videos.c.created.desc())
    with engine.connect() as c:
        return [dict(video_public(v), network_posted=v['network_posted'])
                for v in c.execute(query).mappings()]
def accessible_video(id,u,*,with_result=False):
    columns = (videos,) if with_result else (*VIDEO_SUMMARY, videos.c.path, videos.c.owner)
    with engine.connect() as c:
        v=c.execute(select(*columns).where(videos.c.id==id)).mappings().first()
    if not v: raise HTTPException(404,'Video not found.')
    if v['owner']==u['id']:
        guardian_access(u)
    else:
        scout(u); owner=row(users,v['owner'])
        if not owner or owner['role']!='athlete' or not owner['visible'] or not v['shared'] or v['status']!='complete': raise HTTPException(404,'Video not available.')
    return v
@app.get('/api/videos/{id}')
def get_video(id:str,review:bool=False,u=Depends(auth)):
    video = accessible_video(id, u, with_result=True)
    owner = video['owner'] == u['id']
    response = video_public(video, True, owner=owner)
    file, variant = playback_file(video)
    analysis_variant = response.get('result', {}).get('analysis_variant', 'source')
    response['playback'] = {
        'variant': variant,
        'mime': VIDEO_TYPES.get(file.suffix.lower(), 'application/octet-stream'),
        'synchronized': analysis_variant == variant,
    }
    if review and (result := response.get('result')):
        technique = result.pop('technique', {})
        if owner:
            response['coaching'] = {
                'pose': playback_pose(technique) if response['playback']['synchronized'] else None,
                'moments': review_moments(video['sport'], technique) if response['playback']['synchronized'] else [],
                'export': u['role'] == 'athlete' and ffmpeg_binary() is not None,
            }
    return response


@app.post('/api/videos/{id}/technique', status_code=202)
def update_technique(id: str, u=Depends(participant)):
    with engine.begin() as c:
        guardian_access(u, c, write=True)
        changed = c.execute(update(videos).where(
            videos.c.id == id, videos.c.owner == u['id'], videos.c.status.in_(['complete', 'failed']),
        ).values(status='queued', started=None, error=None)).rowcount
        if not changed:
            raise HTTPException(409, 'Only your completed or failed recordings can be processed again.')
    return {'id': id, 'status': 'queued'}
def playback_file(video, *, original=False):
    source = FILES / video['path']
    rendition = browser_copy(source)
    if not original and rendition.is_file():
        return rendition, 'normalized'
    return source, 'source'


@app.get('/api/videos/{id}/file')
@app.head('/api/videos/{id}/file', include_in_schema=False)
def get_file(id:str,original:bool=False,download:bool=False,u=Depends(auth)):
    video = accessible_video(id, u)
    path, _ = playback_file(video, original=original)
    if not path.is_file():
        raise HTTPException(404, 'Video file unavailable.')
    safe_name = f'recording-{video["id"]}{path.suffix.lower()}' if download else None
    return FileResponse(path, filename=safe_name, media_type=VIDEO_TYPES.get(path.suffix.lower(), 'application/octet-stream'))


@app.get('/api/videos/{id}/clip')
def get_review_clip(id: str, start: float = Query(ge=0, le=180), u=Depends(auth)):
    video = accessible_video(id, u)
    if u['role'] != 'athlete' or video['owner'] != u['id'] or video['status'] != 'complete':
        raise HTTPException(404, 'Video not available.')
    path, _ = playback_file(video)
    if not path.is_file():
        raise HTTPException(404, 'Video file unavailable.')
    try:
        data = encode_review_clip(path, start)
    except (ValueError, OSError):
        raise HTTPException(503, 'Could not save this clip. Try again.') from None
    return Response(data, media_type='video/mp4', headers={
        'Content-Disposition': 'attachment; filename="technique-clip.mp4"',
    })
@app.put('/api/videos/{id}/share')
def share(id:str,b:Share,u=Depends(auth)):
    require(u,'athlete')
    v=row(videos,id)
    if not v or v['owner']!=u['id']: raise HTTPException(404,'Video not found.')
    if b.shared and v['status']!='complete': raise HTTPException(409,'Only completed analyses can be shared.')
    with engine.begin() as c:
        c.execute(update(videos).where(videos.c.id==id).values(shared=b.shared))
        if not b.shared:
            network.remove_media_posts(c, id)
    return {'ok':True}
@app.delete('/api/videos/{id}')
def remove(id:str,u=Depends(participant)):
    v=row(videos,id)
    if not v or v['owner']!=u['id']: raise HTTPException(404,'Video not found.')
    with engine.begin() as c:
        guardian_access(u, c, write=True)
        network.remove_media_posts(c, id)
        removed=c.execute(delete(videos).where(videos.c.id==id,videos.c.owner==u['id'],videos.c.status!='processing')).rowcount
        if not removed: raise HTTPException(409,'Analysis is currently processing.')
        c.execute(insert(discarded_videos).values(path=v['path']))
    remove_discarded_files()
    return {'ok':True}
@app.get('/api/discover')
def discover(
    sport:str='',region:str='',age_group:str='',state:str='',district:str='',
    height:str='',experience:str='',competition_level:str='',position:str='',
    playing_category:str='',discipline:str='',event:str='',preferred:str='',
    weight_category:str='',u=Depends(auth),
):
    scout(u)
    ranges={'Under 14':(0,13),'14-17':(14,17),'18-24':(18,24),'25-34':(25,34),'35+':(35,150)}
    bounds=ranges.get(age_group.replace('–','-'))
    if age_group and not bounds:
        raise HTTPException(422,'Invalid age group.')
    user_fields = ('id','name','role','sport','region','bio','verified','visible','exposures')
    q = select(*(users.c[k] for k in user_fields),
               *(column.label('profile_'+column.name) for column in athlete_profiles.c)
               ).outerjoin(athlete_profiles, athlete_profiles.c.owner == users.c.id).where(
                   users.c.role=='athlete',users.c.visible==True)
    if height:
        match = re.fullmatch(r'(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)', height)
        if not match or float(match[1]) > float(match[2]):
            raise HTTPException(422,'Invalid height filter.')
        q = q.where(athlete_profiles.c.height_cm.between(float(match[1]),float(match[2])))
    if sport:
        if sport not in SPORTS: raise HTTPException(422,'Invalid sport.')
        q=q.where(users.c.sport==sport)
    if region: q=q.where(func.lower(users.c.region).contains(region.lower(),autoescape=True))
    # Exposure-balanced discovery: no performance threshold and no camera-quality input.
    last=select(views.c.last).where(views.c.scout==u['id'],views.c.athlete==users.c.id).scalar_subquery()
    q=q.order_by(func.coalesce(last,0),users.c.exposures,users.c.created,users.c.id)
    if not any((state,district,experience,competition_level,age_group,position,playing_category,
                discipline,event,weight_category,preferred)):
        q = q.limit(20)
    result=[]
    with engine.connect() as c:
        for athlete in c.execute(q.execution_options(yield_per=64)).mappings():
            profile = {col.name: athlete['profile_'+col.name] for col in athlete_profiles.c} if athlete['profile_owner'] else None
            item = merge_profile(public(athlete), athlete, profile)
            if state and str(item.get('state','')).lower()!=state.lower(): continue
            if district and str(item.get('district','')).lower()!=district.lower(): continue
            if experience and item.get('experience')!=experience: continue
            if competition_level and item.get('competition_level')!=competition_level: continue
            if bounds and (item.get('age') is None or not bounds[0]<=item['age']<=bounds[1]): continue
            sport_data=item.get('sport_profile',{})
            if position:
                value=sport_data.get('primary_position') or sport_data.get('position')
                if position.casefold() not in str(value or '').casefold(): continue
            if playing_category and sport_data.get('playing_category')!=playing_category: continue
            if discipline and sport_data.get('discipline')!=discipline: continue
            if event and sport_data.get('event')!=event: continue
            if weight_category and sport_data.get('weight_category')!=weight_category: continue
            if preferred:
                values=(sport_data.get('preferred_foot'),sport_data.get('dominant_hand'))
                if preferred not in values: continue
            result.append(item)
            if len(result) == 20:
                break
    return result
@app.get('/api/athletes/{id}')
def athlete(id:str,u=Depends(auth)):
    scout(u); a=row(users,id)
    if not a or a['role']!='athlete' or not a['visible']: raise HTTPException(404,'Athlete not available.')
    with engine.connect() as c: vv=[video_public(v) for v in c.execute(select(*VIDEO_SUMMARY).where(videos.c.owner==id,videos.c.shared==True,videos.c.status=='complete')).mappings()]
    return {'profile':complete_public_profile(a),'videos':vv}
@app.post('/api/athletes/{id}/view')
def viewed(id:str,u=Depends(auth)):
    scout(u); a=row(users,id)
    if not a or a['role']!='athlete' or not a['visible']: raise HTTPException(404,'Athlete not available.')
    now=time.time()
    with engine.begin() as c:
        existing=c.execute(select(views).where(views.c.scout==u['id'],views.c.athlete==id)).mappings().first()
        if existing:
            changed=c.execute(update(views).where(views.c.scout==u['id'],views.c.athlete==id,views.c.last<now-3600).values(last=now)).rowcount
        else:
            try:
                with c.begin_nested(): c.execute(insert(views).values(scout=u['id'],athlete=id,last=now))
                changed=1
            except IntegrityError: changed=0
        if changed: c.execute(update(users).where(users.c.id==id).values(exposures=users.c.exposures+1))
    return {'ok':True}
@app.get('/api/trials')
def list_trials(u=Depends(auth)):
    if u['role']=='guardian': raise HTTPException(403,'Youth workspaces do not participate in trials.')
    with engine.connect() as c:
        result=[]
        for t in c.execute(select(trials).where(or_(trials.c.scout==u['id'],trials.c.athlete==u['id'])).order_by(trials.c.created.desc())).mappings():
            other=t['athlete'] if t['scout']==u['id'] else t['scout']; name=c.execute(select(users.c.name).where(users.c.id==other)).scalar(); result.append(dict(t,other_name=name))
        return result
@app.post('/api/trials',status_code=201)
def create_trial(b:Trial,u=Depends(auth)):
    scout(u); a=row(users,b.athlete)
    if not a or a['role']!='athlete' or not a['visible']: raise HTTPException(404,'Athlete not available.')
    id=uid()
    with engine.begin() as c: c.execute(insert(trials).values(id=id,scout=u['id'],athlete=a['id'],title=b.title,details=b.details,status='pending',created=time.time()))
    return {'id':id}
@app.put('/api/trials/{id}')
def decide(id:str,b:Decision,u=Depends(auth)):
    t=row(trials,id)
    if not t or u['id'] not in (t['athlete'],t['scout']): raise HTTPException(404,'Invitation not found.')
    allowed=('accepted','declined') if u['id']==t['athlete'] else ('withdrawn',)
    if b.status not in allowed: raise HTTPException(422,'Invalid decision.')
    with engine.begin() as c:
        if not c.execute(update(trials).where(trials.c.id==id,trials.c.status=='pending').values(status=b.status)).rowcount: raise HTTPException(409,'Invitation already resolved.')
    return {'ok':True}
@app.get('/api/admin/organizations')
def organizations(u=Depends(auth)):
    require(u,'admin')
    with engine.connect() as c: return [public(x) for x in c.execute(select(users).where(users.c.role.in_(network.PROS))).mappings()]
@app.put('/api/admin/organizations/{id}')
def verify(id:str,b:Verify,u=Depends(auth)):
    require(u,'admin')
    with engine.begin() as c:
        if not c.execute(update(users).where(users.c.id==id,users.c.role.in_(network.PROS)).values(verified=b.verified)).rowcount: raise HTTPException(404,'Organization not found.')
    return {'ok':True}
@app.get('/')
def index(): return FileResponse(Path(__file__).parent/'static'/'index.html')


@app.get('/cue-review.html', include_in_schema=False)
@app.get('/static/cue-review.html', include_in_schema=False)
def old_review(): return RedirectResponse('/')


app.mount('/static',StaticFiles(directory=Path(__file__).parent/'static'),name='static')
