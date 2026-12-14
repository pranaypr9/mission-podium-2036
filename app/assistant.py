"""Optional local text generation. No video data or external API calls."""
import json
from http.client import HTTPConnection
from threading import BoundedSemaphore

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select

from .db import engine, videos
from .security import auth

router = APIRouter(prefix='/api/assistant')
MODEL = 'qwen2.5:0.5b'
slots = BoundedSemaphore(1)


def ollama(path, payload=None):
    client = HTTPConnection('127.0.0.1', 11434, timeout=45 if payload else 2)
    try:
        client.request('POST' if payload else 'GET', '/api/'+path,
                       json.dumps(payload).encode() if payload else None,
                       {'Content-Type':'application/json'})
        response = client.getresponse()
        if response.status != 200:
            raise ValueError()
        return json.loads(response.read(1024*1024))
    except (OSError, ValueError) as exc:
        raise HTTPException(503, 'Local AI unavailable. Built-in summaries still work.') from exc
    finally:
        client.close()


@router.get('')
def available(u=Depends(auth)):
    if u['role']!='athlete':
        return {'enabled':False}
    try:
        return {'enabled':any(m['name']==MODEL for m in ollama('tags')['models'])}
    except HTTPException:
        return {'enabled':False}


class Prompt(BaseModel):
    recording: str = Field(default='',max_length=36)
    question: str = Field(default='',max_length=300)


@router.post('')
def generate(b: Prompt, u=Depends(auth)):
    if u['role']!='athlete':
        raise HTTPException(403,'Athletes only.')
    if b.recording:
        with engine.connect() as c:
            raw=c.scalar(select(videos.c.result).where(videos.c.owner==u['id'],
                videos.c.status=='complete', videos.c.id==b.recording))
        if not raw:
            raise HTTPException(404,'Recording unavailable.')
        result=json.loads(raw)
        # The small model ranks evidence. It cannot author new claims.
        facts = [f"{m['label']} {m['value']} {m.get('unit','')}".strip()
                 for m in result.get('metrics',[]) if m.get('value') is not None]
        facts += result.get('guidance',[])
        query = b.question.lower()
        if any(token in query for token in ('how long','duration','length')):
            facts=[fact for fact in facts if fact.startswith('Clip duration')]
        elif any(token in query for token in ('camera','lighting','framing','improve')):
            facts=result.get('guidance',[])
        elif any(token in query for token in ('knee','elbow','hip','shoulder')):
            facts=[fact for fact in facts if any(j in query and j in fact.lower()
                   for j in ('knee','elbow','hip','shoulder'))]
        if not facts:
            return {'answer':'No matching observations were recorded.'}
        goal='Pick the most relevant observation for this question. '+b.question
        prefix=''
    else:
        from .network import posts, member, AWARDS
        with engine.connect() as c:
            if not member(c,u['id']):
                raise HTTPException(403,'Join the network first.')
            verified=c.scalars(select(posts.c.body).where(posts.c.author==u['id'],
                posts.c.verified, posts.c.kind.in_(AWARDS)).order_by(posts.c.created.desc()).limit(5)).all()
        prefix=f"{u['sport']} athlete based in {u['region']}. "
        facts = [v[:400] for v in verified] or ([u['bio']] if u['bio'] else [])
        if not facts:
            return {'answer':prefix.strip()}
        goal='Select the most specific sporting accomplishment for the first line of a sports CV.'
        if verified:
            prefix+='Verified achievement — '
    if len(facts)==1:
        return {'answer':prefix+facts[0]}
    if not slots.acquire(blocking=False):
        raise HTTPException(429,'Local assistant is busy. Try again shortly.')
    try:
        choices={str(i):fact for i,fact in enumerate(facts)}
        schema={'type':'object','properties':{'choice':{'type':'string','enum':list(choices)}},
                'required':['choice'],'additionalProperties':False}
        answer=ollama('generate',dict(model=MODEL,stream=False,format=schema,
            system='Return only a JSON object with the best matching choice ID.',
            prompt=goal+'\n'+json.dumps(choices,ensure_ascii=False),options={'temperature':0,'num_predict':30}))
        try:
            key=json.loads(answer['response'])['choice']
            return {'answer':prefix+choices[key]}
        except (ValueError, KeyError, TypeError):
            raise HTTPException(503,'Could not select a supported observation.')
    finally:
        slots.release()
