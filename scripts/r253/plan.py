"""One-way transfer of synthetic cases after product prompt extraction in an offline profile."""
from pathlib import Path
import os,json,hashlib,sys
phase,=sys.argv[1:]
base=Path(os.environ['BASE'])
assert phase in ('gen','org')
src=Path((base/'runs'/('compose.log' if phase=='gen' else 'routing.log')).read_text().splitlines()[0])/(phase+'.json')
q=json.loads(src.read_bytes())
assert len(q)==len(set((r['id'],r['arm']) for r in q))==(32 if phase=='gen' else 40)
for r in q:
    assert r['input']<=11000 and r['max_tokens']==(768 if phase=='gen' else 512)
    assert r['input']==192+len(json.dumps(r['messages'],separators=(',',':'),ensure_ascii=False).encode())
    assert [m['role'] for m in r['messages']]==['system','user']+(['user'] if r['arm']=='decks' else [])
    assert r['format']=={'true-recall':'array','decks':'plain'}.get(r['arm'],'object')
upper=sum(1.25*(r['input']*.00008274389131008+r['max_tokens']*.00024823167393024) for r in q)
assert upper<(28 if phase=='gen' else 30)
with (base/'secure'/(phase+'.json')).open('xb') as f:f.write(src.read_bytes())
print(phase,len(q),upper)
with open('research/r253/'+phase+'-plan.json','x') as out:json.dump(dict(n=len(q),upper=upper,sha=hashlib.sha256(src.read_bytes()).hexdigest(),arms=sorted(set(r['arm'] for r in q)),model='deepseek/deepseek-v4-pro-0813',route='Baidu',temperature=0,reasoning=False),out,indent=2)
