"""Supplemental development-only ablation. Frozen candidate and independent panel are not used."""
import os,subprocess,json,struct
from pathlib import Path
from metrics import evaluate
import math
base=Path(os.environ['BASE'])
root=Path('research/r252')
def read(p):return json.loads(p.read_bytes())
lab=base/'fields'
lab.mkdir(exist_ok=True)
(lab/'runs').mkdir(exist_ok=True)
(lab/'assets').mkdir(exist_ok=True)
data=read(base/'dev.json')
body={d['p']:d['t'] for d in read(base/'dev-chunks.json')['body']['fragments']}
docs=[dict(d,text=body[d['path']]) for d in data['docs']]
title=[d['title'] for d in docs]
if not (lab/'dev-mini.bin').exists():
    (lab/'dev-chunks.json').write_text(json.dumps(dict(fields=dict(fragments=[dict(t=t) for t in title],queries=[]))))
    subprocess.run(['python3','-B','scripts/r252/local.py','mini','dev'],env=dict(os.environ,BASE=str(lab)),check=True)
vec={}
for folder in [base,lab]:
    v=struct.iter_unpack('<384f',(folder/'dev-mini.bin').read_bytes())
    for t,x in zip(read(folder/'dev-mini.json')['texts'],v,strict=True):
        norm=math.hypot(*x)
        vec[t]=[j/norm for j in x]
def cos(q,t):return sum(i*j for i,j in zip(vec[q],vec[t],strict=True))
qrels={q['id']:q['grades'] for q in data['qs']}
result={}
for weight in [0,.25,.5,1]:
    def order(q,d):return (1-weight)*cos(q,d['text'])+weight*cos(q,d['title'])
    rows=[dict(id=q['id'],paths=[d['path'] for d in sorted(docs,key=lambda d:(-order(q['query'],d),d['path']))[:30]]) for q in data['qs']]
    result[weight]=evaluate(rows,qrels)[0]
assert abs(result[0]['ndcg']-read(root/'ablation.json')['mini']['body']['dense']['ndcg'])<1e-6
with (root/'fields.json').open('x') as out:json.dump(result,out,indent=2)
print({k:v['ndcg'] for k,v in result.items()})
