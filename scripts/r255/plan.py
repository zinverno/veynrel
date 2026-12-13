"""Price and seal an offline synthetic queue. Does not dispatch requests."""
import json,sys,hashlib,os
from decimal import Decimal as D
from pathlib import Path
assert __debug__
base=Path(os.environ['BASE'])
dest=base/'secure'
root=Path('research/r255')
phase,=sys.argv[1:]
assert phase in ('gen','joint','dupe','conflict','org0','org1','org2','org3','validate','audit')
org=phase.startswith('org')
count,cap=(48,25) if org else (60,60) if phase=='gen' else (120,60)
model,tag='deepseek/deepseek-v4-pro-0813','baidu'
e,=[x for x in json.load(open(root/'catalog.json'))[model] if x['tag']==tag]
p=D(e['pricing']['prompt']);q=D(e['pricing']['completion'])
src=base/(phase+'.json')
rows=json.loads(src.read_bytes())
assert len(rows)==len(set((r['id'],r.get('arm')) for r in rows))==count
upper=D(0)
for x in rows:
 m=x['input'];t=x['max_tokens']
 assert m==192+len(json.dumps(x['messages'],ensure_ascii=False,separators=(',',':')).encode())
 assert 0<m<=(11000 if (phase=='gen' or org) else 3500) and t==(768 if phase=='gen' else 512 if org else 256)
 upper+=(m*p+t*q)*D('1.25')
assert upper<=cap,upper
sha=hashlib.sha256(src.read_bytes()).hexdigest()
prior=json.loads(Path('research/r254/ledger.json').read_bytes())
assert prior['aggregate']=='70.2369913820210377911'
events=[json.loads(line) for line in (dest/'ledger.ndjson').read_bytes().splitlines()] if (dest/'ledger.ndjson').exists() else []
phases=json.loads((dest/'phases.json').read_bytes())
assert phase not in phases and len(phases)==len([x for x in events if x['event']=='closed'])
assert sum(D(e['spent']) for e in events if e['event']=='closed')+upper<=100
assert D(prior['aggregate'])+100<=250
with (dest/(phase+'.json')).open('xb') as f:f.write(src.read_bytes())
plan=dict(n=count,model=model,provider=e['provider_name'],country=e['country'],promptRate=str(p),completionRate=str(q),maxInput=max(x['input'] for x in rows),maxOutput=t,upper=str(upper),sha=sha)
with (root/(phase+'-plan.json')).open('x') as out:json.dump(plan,out,indent=2)
phases[phase]=[count,cap,sha]
(dest/'phases.json').write_text(json.dumps(phases))
print(plan)
