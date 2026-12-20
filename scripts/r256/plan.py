"""Sign one synthetic batch for the private one-shot transport. No credentials or network."""
import hashlib,os,json,re,sys
from decimal import Decimal as D
from pathlib import Path
assert __debug__
root=Path('research/r256')
secure=Path(os.environ['BASE'])/'secure'
phase,=sys.argv[1:]
match=re.fullmatch(r'(glm|kimi)-(pilot|dev|limit|dense|stability)-(\d+)',phase)
model={'glm':'z-ai/glm-5.4','kimi':'moonshotai/kimi-k2.6'}[match[1]]
e,=json.loads((root/'catalog.json').read_bytes())[model]
p,q=[D(e['pricing'][k]) for k in ('prompt','completion')]
src=secure.parent/(phase+'.json')
rows=json.loads(src.read_bytes())
assert len(rows)==len(set(r['id'] for r in rows))==24
upper=D(0)
for x in rows:
 m=x['input'];t=x['max_tokens']
 assert m==192+len(json.dumps(x['messages'],ensure_ascii=False,separators=(',',':')).encode())
 assert 0<m<=3500 and t==(512 if match[2]=='limit' else 256)
 upper+=(m*p+t*q)*D('1.25')
sha=hashlib.sha256(src.read_bytes()).hexdigest()
prior=json.loads(Path('research/r255/ledger.json').read_bytes())
assert prior['aggregate']=='100.3138256928227203511'
ledger=secure/'ledger.ndjson'
events=list(map(json.loads,ledger.read_bytes().splitlines())) if ledger.exists() else []
phases=json.loads((secure/'phases.json').read_bytes())
assert phase not in phases and len(phases)==len([x for x in events if x['event']=='closed'])
assert sum(D(e['spent']) for e in events if e['event']=='closed')+upper<=75
assert D(prior['aggregate'])+75<=250 and upper<=18
plan=dict(n=len(rows),model=model,provider=e['provider_name'],country=e['country'],promptRate=str(p),completionRate=str(q),maxInput=max(x['input'] for x in rows),maxOutput=t,upper=str(upper),sha=sha)
with (secure/src.name).open('xb') as f:f.write(src.read_bytes())
with (root/(phase+'-plan.json')).open('x') as out:json.dump(plan,out,indent=2)
phases[phase]=[len(rows),18,sha]
(secure/'phases.json').write_text(json.dumps(phases))
print(plan)
