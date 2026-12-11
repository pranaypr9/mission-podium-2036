import hashlib, hmac, secrets, time
from fastapi import HTTPException, Request
from sqlalchemy import select
from .db import engine, users, sessions

def hash_password(p):
    salt=secrets.token_hex(16); return salt+'$'+hashlib.scrypt(p.encode(),salt=bytes.fromhex(salt),n=2**14,r=8,p=1,dklen=32).hex()
def check_password(p,h):
    try:
        salt,digest=h.split('$'); result=hashlib.scrypt(p.encode(),salt=bytes.fromhex(salt),n=2**14,r=8,p=1,dklen=32).hex(); return hmac.compare_digest(result,digest)
    except (ValueError,TypeError): return False
def token_hash(t): return hashlib.sha256(t.encode()).hexdigest()
def auth(req:Request):
    token=req.cookies.get('podium_session','')
    if not token: raise HTTPException(401,'Sign in first.')
    with engine.connect() as c:
        u=c.execute(select(users).join(sessions,sessions.c.user_id==users.c.id).where(sessions.c.token==token_hash(token),sessions.c.expires>time.time())).mappings().first()
    if not u: raise HTTPException(401,'Session expired. Sign in again.')
    return dict(u)
def public(u): return {k:u[k] for k in ('id','name','role','sport','region','bio','verified','visible','exposures')}
