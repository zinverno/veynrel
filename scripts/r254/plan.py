"""Price and seal an offline synthetic queue. Does not dispatch requests."""
import json,sys,hashlib,os
from decimal import Decimal as D
from pathlib import Path
assert __debug__
base=Path(os.environ['BASE'])
dest=base/'secure'
root=Path('research/r254')
phase,=sys.argv[1:]
count,cap={'gen':(84,72),'dev':(120,65),'schema':(120,60),'glm':(24,36),'kimi':(24,30),'audit':(120,70),'org':(40,28)}[phase]
model,tag={'kimi':('moonshotai/kimi-k2.6','digitalocean'),'glm':('z-ai/glm-5.4','primeintellect')}.get(phase,('deepseek/deepseek-v4-pro-0813','baidu'))
e,=[x for x in json.load(open(root/'catalog.json'))[model] if x['tag']==tag]
p=D(e['pricing']['prompt']);q=D(e['pricing']['completion'])
if phase=='gen':
 src=Path((base/'runs/compose.log').read_text().splitlines()[0])/'gen.json'
else:src=base/(phase+'.json')
rows=json.loads(src.read_bytes())
assert len(rows)==len(set((r['id'],r.get('arm')) for r in rows))==count
upper=D(0)
for x in rows:
 m=x['input'];t=x['max_tokens']
 assert m==192+len(json.dumps(x['messages'],ensure_ascii=False,separators=(',',':')).encode())
 assert 0<m<=(11000 if phase in ('gen','org') else 3500) and t==(768 if phase=='gen' else 512 if phase=='org' else 256)
 upper+=(m*p+t*q)*D('1.25')
assert upper<cap,upper
sha=hashlib.sha256(src.read_bytes()).hexdigest()
prior=json.loads(Path('research/r253/ledger.json').read_bytes())
assert prior['aggregate']=='50.1680816776244240211'
events=[json.loads(line) for line in (dest/'ledger.ndjson').read_bytes().splitlines()] if (dest/'ledger.ndjson').exists() else []
phases=json.loads((dest/'phases.json').read_bytes())
assert phase not in phases and len(phases)==len([x for x in events if x['event']=='closed'])
assert sum(D(e['spent']) for e in events if e['event']=='closed')+upper<=100
with (dest/(phase+'.json')).open('xb') as f:f.write(src.read_bytes())
plan=dict(n=count,model=model,provider=e['provider_name'],country=e['country'],promptRate=str(p),completionRate=str(q),maxInput=max(x['input'] for x in rows),maxOutput=t,upper=str(upper),sha=sha)
with (root/(phase+'-plan.json')).open('x') as out:json.dump(plan,out,indent=2)
phases[phase]=[count,cap,sha]
(dest/'phases.json').write_text(json.dumps(phases))
print(plan)
