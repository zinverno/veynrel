"""Publish no account, IDs, response texts or balances. Exact decimal maximum across the three receipts."""
from pathlib import Path
from decimal import Decimal as D
import hashlib,json,os
root=Path('research/r253')
secure=Path(os.environ['BASE'])/'secure'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=Path(os.environ['PREV'])/'secure/ledger.ndjson'
assert sha(prior)=='52002a9fef894104bf7d4b87f2f6755c45bbb5a6737a02e7e8509526b146d25b'
receipts=[];pending=None;phases={};sources={};ids=set();notes=[]
rates={'dev':D('.00008274389131008'),'audit':D('.00008274389131008'),'emb':D('.0000010763181'),'rerank':D('.0000021526362')}
hold=D('0.2888796105363168')
rates.update({k:rates['dev'] for k in ['slot','dense','gen','org']})
for name in ['ledger','emb','rerank']:
    path=secure/(name+'.ndjson')
    sources[name]=sha(path)
    for e in map(json.loads,path.read_bytes().splitlines()):
        event=e['event']
        if event=='consent':
            phase=e['phase']
            assert phase not in phases and pending is None and (name!='ledger' or e['previous']==sha(prior))
            assert e['sha']==sha(secure/(phase+'.json')) and D(e['held'])==D('37.35791214077125')+D('0.2592986693929632')+(hold if phase in ('audit','dense','gen','org') else 0)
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
        if event=='reserved_unknown':
            assert not gid and phase=='slot' and e['slot']==119 and pending['sha']==e['sha'] and D(pending['reserve'])==hold
            unknown=dict(pending,debitAtCheck=e['debit_at_check'])
            spent+=hold
            pending=None
        if event=='closed':
            assert not pending and D(e['spent'])==spent<=D(phases[phase]['estimate'])<=D(phases[phase]['limit'])
            phases[phase]['spent']=e['spent']
assert not pending and len(ids)==len(receipts)==len({r['sha'] for r in receipts})==595
total=sum(D(p['spent']) for p in phases.values())
aggregate=D('23.9923948994767741202')+total
assert total<150 and aggregate<250 and phases['audit']['n']==120
data=dict(prior=sha(prior),source=sources,phases=phases,verified=len(ids),heldBefore='37.35791214077125',priorWithin250='23.9923948994767741202',
 includedHold='0.2592986693929632',newExposure=str(total),aggregate=str(aggregate),availableWithin250=str(250-aggregate),
 retries=0,unresolvedNew=1,unknown=unknown,settledExposure=str(total-hold),unstarted=["slot-120"],metadata=notes,rows=receipts)
with (root/'ledger.json').open('x') as out:json.dump(data,out,indent=2)
print(total,aggregate)
