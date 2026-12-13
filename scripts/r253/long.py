"""Replication on the disclosed multi-topic series. Uses already computed BGE-M3 vectors."""
from pathlib import Path
import os,json,sys,math,struct
sys.path.insert(0,'scripts/r252')
from metrics import evaluate
p=Path(os.environ['PREV'])
def read(f):return json.loads((p/(f+'.json')).read_bytes())
data=read('dev-chunks')
truth={q['id']:q['grades'] for q in data['long']['queries']}
results={}
for engine,dim in [('mini',384),('bge',1024)]:
    v={}
    for t,x in zip(read('dev-'+engine)['texts'],struct.iter_unpack('<'+str(dim)+'f',(p/('dev-'+engine+'.bin')).read_bytes()),strict=True):
        norm=math.hypot(*x); v[t]=[j/norm for j in x]
    rows={a:[] for a in ('long','compact','max10','max30')}
    for q in data['long']['queries']:
        scores={}
        u=v[q['query']]
        for arm in ['long','compact']:
            h=scores[arm]={}
            for f in data[arm]['fragments']:h[f['p']]=max(h.get(f['p'],-2),sum(x*y for x,y in zip(u,v[f['t']])))
        for k in (10,30):
            h=scores['long']
            scores['max'+str(k)]={p:max(h[p],scores['compact'][p]) for p in sorted(h,key=h.get,reverse=True)[:k]}
        for name,h in scores.items():rows[name].append(dict(id=q['id'],paths=sorted(h,key=h.get,reverse=True)[:30]))
    results[engine]={k:evaluate(r,truth)[0] for k,r in rows.items()}
    print(engine,{k:round(x['ndcg'],4) for k,x in results[engine].items()})
with open('research/r253/long.json','x') as out:json.dump(results,out,indent=2)
