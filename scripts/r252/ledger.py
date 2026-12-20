"""Publish no account, IDs, response texts or balances. Exact decimal maximum across the three receipts."""
from pathlib import Path
from decimal import Decimal as D
import hashlib,json,os
root=Path('research/r252')
secure=Path(os.environ['BASE'])/'secure'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=Path(os.environ['PREV'])/'secure/ledger.ndjson'
assert sha(prior)=='724f9fbd404b5221be6e56fdf7f3b48d0e85964c94d37d34940a65129f925bb4'
receipts=[];pending=None;phases={};sources={};ids=set();notes=[]
rates={'dev':D('.00008274389131008'),'audit':D('.00008274389131008'),'emb':D('.0000010763181'),'rerank':D('.0000021526362')}
for name in ['ledger','emb','rerank']:
    path=secure/(name+'.ndjson')
    sources[name]=sha(path)
    for e in map(json.loads,path.read_bytes().splitlines()):
        event=e['event']
        if event=='consent':
            phase=e['phase']
            assert phase not in phases and pending is None and (name!='ledger' or e['previous']==sha(prior))
            assert e['sha']==sha(secure/(phase+'.json')) and D(e['held'])==D('37.35791214077125')+D('0.2592986693929632')
            phases[phase]=dict(sha=e['sha'],limit=e['limit'],estimate=e['upper'],n=0)
            spent=D(0)
            continue
        if event=='intent':
            assert not pending and e['slot']==phases[phase]['n']+1
            phases[phase]['n']+=1
            pending=dict(phase=phase,**{k:e[k] for k in ['slot','provider','model','reserve','inputLimit','outputLimit','sha']})
            gid=None
        if event=='headers':
            assert pending and e['http']==200 and e['gid'] and e['gid'] not in ids
            ids.add(e['gid']);gid=e['gid']
        if event=='body':assert gid and e['gid']==gid
        if event=='metadata_timeout':notes.append({'phase':phase,'slot':e['slot'],'event':event})
        if event=='receipt':
            assert e['provider_ok'] and e['model_ok'] and gid
            pending.update({k:e[k] for k in ['input','output','cost','billed','debit','ms']})
            pending.update(cached=e.get('cached',0))
        if event=='settled':
            bill=[D(pending[k]) for k in ('cost','billed','debit')]
            c=pending['cached']
            theoretical=rates[phase]*(pending['input']-c)+c*D('.000002632760178048')+(pending['output'] or 0)*D('.00024823167393024')
            assert max(bill)<=D(pending['reserve']) and max(abs(x-theoretical) for x in bill)<D('.00000002')
            spent+=max(bill)
            assert spent==D(e['spent'])
            pending.update(exposure=str(max(bill)))
            receipts.append(pending);pending=None
        if event=='closed':
            assert not pending and D(e['spent'])==spent<=D(phases[phase]['estimate'])<=D(phases[phase]['limit'])
            phases[phase]['spent']=e['spent']
assert not pending and len(ids)==len(receipts)==len({r['sha'] for r in receipts})==205
total=sum(D(p['spent']) for p in phases.values())
aggregate=D('16.77959798861596115')+total
assert total<100 and aggregate<250 and phases['audit']['n']==120
data=dict(prior=sha(prior),source=sources,phases=phases,verified=len(ids),heldBefore='37.35791214077125',priorWithin250='16.77959798861596115',
 includedHold='0.2592986693929632',newExposure=str(total),aggregate=str(aggregate),availableWithin250=str(250-aggregate),
 retries=0,unresolvedNew=0,metadata=notes,rows=receipts)
with (root/'ledger.json').open('x') as out:json.dump(data,out,indent=2)
print(total,aggregate)
