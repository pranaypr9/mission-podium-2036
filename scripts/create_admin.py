import getpass, time, uuid
from sqlalchemy import insert
from app.db import init,engine,users
from app.security import hash_password
if __name__=='__main__':
    init(); email=input('Admin email: ').strip().lower(); p=getpass.getpass('Password (12+ characters): ')
    if len(p)<12 or len(p)>128: raise SystemExit('Invalid password length')
    with engine.begin() as c: c.execute(insert(users).values(id=str(uuid.uuid4()),email=email,password=hash_password(p),name='Platform Administrator',role='admin',sport='Football',region='India',bio='',verified=True,visible=False,exposures=0,created=time.time()))
    print('Admin created.')
