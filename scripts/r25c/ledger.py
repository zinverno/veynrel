"""Reconcile private dispatch records without exporting account details, receipts IDs or text."""
import os,hashlib,json
from decimal import Decimal as D
from pathlib import Path
from collections import Counter
base=Path(os.environ['BASE'])
root=Path('research/r25c')
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=Path(os.environ['PREV'])/'secure/ledger.ndjson'
assert digest(prior)=='17739abd870c4763e7a2a4712f87ba4e30f90d1f6767a7b73cbed8a50d561ce7'
path=base/'secure/ledger.ndjson'
events=list(map(json.loads,path.read_bytes().splitlines()))
rows=[];phases={};stops=[];ids=set();pending=None
p,q,c=map(D,['0.00008274389131008','0.00024823167393024','0.000002632760178048'])
for e in events:
    event=e['event']
    if event=='consent':
        phase=e['phase']
        assert phase not in phases and e['previous']==digest(prior) and pending is None
        assert e['sha']==digest(base/'secure'/(phase+'.json'))
        assert D(e['held'])==D('37.35791214077125')
        phases[phase]=dict(queue=e['sha'],estimate=e['upper'],attempts=0)
        continue
    tag=dict(phase=phase,slot=e['slot'])
    if event=='intent':
        assert pending is None and e['slot']==phases[phase]['attempts']+1
        pending=dict(**tag,body=e['sha'],reserve=e['reserve'],inputLimit=e['inputLimit'],outputLimit=e['outputLimit'],settled=False)
        phases[phase]['attempts']+=1
        rows.append(pending);gid=None
    if event=='held':
        assert pending and pending['slot']==9 and phase=='property' and gid is None and e['unchanged']
        assert D(e['amount'])==D(pending['reserve'])
        pending.update(exposure=e['amount'],status='unconfirmed connection timeout',firstUnstarted=e['firstUnstarted'])
        pending=None
    if event=='headers':
        assert e['http']==200 and e['gid'] and e['gid'] not in ids
        ids.add(e['gid']);gid=e['gid']
    if event=='body':assert gid and gid==e['gid']
    if event in ('stop','metadata_timeout'):stops.append(dict(**tag,event=event,reason=e.get('why',e.get('endpoint'))))
    if event=='receipt':
        assert e['provider_ok'] and e['model_ok']
        pending.update({k:e[k] for k in ('cost','debit','billed','input','output','ms')})
        pending['cached']=e.get('cached',0)
    if event=='settled':
        r=pending
        assert r and r['slot']==tag['slot']
        r['cached']=e.get('cached',r['cached'])
        bill=[D(r[k]) for k in ('cost','debit','billed')]
        assert min(bill)>0 and max(bill)-min(bill)<=D('1e-8') and max(bill)<=D(r['reserve'])
        assert 0<=r['cached']<=r['input']<=r['inputLimit'] and 0<r['output']<=r['outputLimit']
        assert abs(D(r['billed'])-((r['input']-r['cached'])*p+c*r['cached']+q*r['output']))<=D('1e-8')
        r['exposure']=str(max(bill));r['settled']=True;pending=None
    if event=='closed':assert pending is None and sum(D(r['exposure']) for r in rows if r['phase']==phase)==D(e['spent'])
assert events[-1]['event']=='closed' and len(ids)==len(rows)-1 and len(rows)==len(set(r['body'] for r in rows))
assert list(phases)==['dev','qualification','final-dev','property','audit']
assert len(rows)==136+sum(json.loads((root/'plan.json').read_bytes())[k] for k in ('main','sample'))
for field in ('intent','written','headers','body','receipt','settled'):assert sum(e['event']==field for e in events)==len(rows)-(field!='intent')
def totals(items):
    return {k:str(sum(D(r[k]) for r in items if k in r)) for k in ('billed','debit','exposure','reserve')}
for name,phase in phases.items():
    phase.update(totals([r for r in rows if r['phase']==name]))
    assert D(phase['estimate'])==D(phase['reserve'])
assert sum(D(v['exposure']) for k,v in phases.items() if k!='audit')<=14 and D(phases['audit']['estimate'])<=36
data=dict(predecessor=digest(prior),source=digest(path),model='deepseek/deepseek-v4-pro-0813',provider='baidu',country='cn',
    oldHolds='37.262590719040',oldUnknown='0.09532142173125',overall=250,priorExposure='5.83562727171935683',stageLimit=50,developmentLimit=14,auditLimit=36,
    heldThisStage=next(r["exposure"] for r in rows if not r["settled"]),rates=dict(input=str(p),output=str(q),cached=str(c)),phases=phases,verified=len(ids),unresolved=1,
    total=totals(rows),stops=stops,attempts=rows)
assert D(data['total']['exposure'])<=50 and D(data['priorExposure'])+50<=250
with (root/'ledger.json').open('x') as out:json.dump(data,out,indent=2);out.write('\n')
print(phases,data['total'],stops)
