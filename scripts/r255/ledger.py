"""Reconcile local append-only receipts without exporting secrets or response ids."""
from pathlib import Path
from decimal import Decimal as D
import hashlib,json,os
root=Path('research/r255')
secure=Path(os.environ['BASE'])/'secure'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=Path(os.environ['PREV'])/'secure/ledger.ndjson'
assert sha(prior)=='ea1603237161e10718f74c34f0a40d85d938a55516dd92d05500000026ac79b3'
receipts=[];pending=None;phases={};ids=set();notes=[]
held=D('37.35791214077125')+D('0.2592986693929632')+D('0.2888796105363168')
catalog=json.load(open(root/'catalog.json'))
file=secure/'ledger.ndjson'
for e in map(json.loads,file.read_bytes().splitlines()):
    event=e['event']
    if event=='consent':
        phase=e['phase']
        assert phase not in phases and pending is None and e['previous']==sha(prior)
        assert e['sha']==sha(secure/(phase+'.json')) and D(e['held'])==held
        plan=json.load(open(root/(phase+'-plan.json')))
        assert plan['sha']==e['sha'] and D(plan['upper'])==D(e['upper'])
        pricing,=[r['pricing'] for r in catalog[plan['model']] if r['provider_name']==plan['provider']]
        phases[phase]=dict(sha=e['sha'],limit=e['limit'],estimate=e['upper'],n=0)
        spent=D(0)
    elif event=='intent':
        assert not pending and e['slot']==phases[phase]['n']+1
        phases[phase]['n']+=1
        pending=dict(phase=phase,**{k:e[k] for k in ['slot','provider','model','reserve','inputLimit','outputLimit','sha']})
        assert pending['model']==plan['model'] and pending['provider']==plan['provider']
        gid=None
        connected=written=False
    elif event=='empty_tls_failure':
        assert pending and not connected and not written and e['slot']==pending['slot']
        notes.append({'phase':phase,'slot':e['slot'],'event':event})
    elif event=='connected':
        assert pending and not connected and not written and e['slot']==pending['slot']
        connected=True
    elif event=='written':
        assert pending and connected and not written and e['slot']==pending['slot']
        written=True
    elif event=='headers':
        assert pending and written and not gid and e['slot']==pending['slot'] and e['http']==200 and e['gid'] and e['gid'] not in ids
        ids.add(e['gid']);gid=e['gid']
    elif event=='body':assert gid and e['gid']==gid
    elif event=='metadata_timeout':
        notes.append({'phase':phase,'slot':e['slot'],'event':event})
    elif event=='continuation':
        assert not pending and phase==e['phase'] and phases[phase]['n']==e['completed']=={'conflict':73,'org0':25}[phase]
        assert e['start']==e['completed']+1
        notes.append({k:e[k] for k in ('event','phase','completed','start','reason')})
    elif event=='receipt':
        if e.get('recovered'):
            assert e['slot']=={'conflict':73,'org0':25}[phase]
            notes.append(dict(phase=phase,slot=e['slot'],event='recovered receipt'))
        if e.get('missingBody'):
            assert phase=='org0' and e['slot']==25 and e['cost'] is None and e['ms'] is None
            assert not (secure/'org0-25.out').exists()
            pending['missingBody']=True
        assert written and pending and 'debit' not in pending and e['provider_ok'] and e['model_ok'] and gid and pending
        pending.update({k:e[k] for k in ['input','output','cost','billed','debit','ms','cached']})
    elif event=='settled':
        fields=('billed','debit') if pending.get('missingBody') else ('cost','billed','debit')
        bill=[D(pending[k]) for k in fields]
        c=pending['cached']
        assert 0<=c<=pending['input']<=pending['inputLimit'] and 0<pending['output']<=pending['outputLimit']
        theoretical=D(pricing['prompt'])*(pending['input']-c)+c*D(pricing['input_cache_read'])+pending['output']*D(pricing['completion'])
        assert max(bill)<=D(pending['reserve']) and max(abs(x-theoretical) for x in bill)<D('.00000002')
        spent+=max(bill)
        assert spent==D(e['spent'])
        pending.update(exposure=str(max(bill)))
        receipts.append(pending);pending=None
    elif event=='closed':
        assert not pending and phases[phase]['n']==plan['n'] and D(e['spent'])==spent<=D(phases[phase]['estimate'])<=D(phases[phase]['limit'])
        phases[phase]['spent']=e['spent']
    else:assert event in ('observed','usage')
assert not pending and len(ids)==len(receipts)==len({r['sha'] for r in receipts})
total=sum(D(p['spent']) for p in phases.values())
aggregate=D('70.2369913820210377911')+total
assert total<=100 and aggregate<=250 and phases['gen']['n']==60
data=dict(prior=sha(prior),source=sha(file),phases=phases,verified=len(ids),heldBefore=str(held),priorWithin250='70.2369913820210377911',
 includedHolds=['0.2592986693929632','0.2888796105363168'],newExposure=str(total),aggregate=str(aggregate),availableWithin250=str(250-aggregate),
 missingBodies=sum(bool(r.get("missingBody")) for r in receipts),singleWrites=len(receipts),retries=0,unresolvedNew=0,metadata=notes,rows=receipts)
with (root/'ledger.json').open('x') as out:json.dump(data,out,indent=2)
print(total,aggregate)
