"""Reconcile private dispatch events. Export only sanitized synthetic usage and cost."""
import hashlib,json,os
from decimal import Decimal as D
from pathlib import Path
assert __debug__
root=Path('research/r256')
secure=Path(os.environ['BASE'])/'secure'
prev=json.loads(Path('research/r255/ledger.json').read_bytes())
prior=Path(os.environ['PREV'])/'secure/ledger.ndjson'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert prev['source']==sha(prior) and prev['aggregate']=='100.3138256928227203511'
catalog=json.loads((root/'catalog.json').read_bytes())
path=secure/'ledger.ndjson'
ids=set()
rows=[]
metadata=[]
phases={}
stage='closed'
unknown=[]
used=D(0)
held=D(prev['heldBefore'])
for e in map(json.loads,path.read_bytes().splitlines()):
    k=e['event']
    if k in ('metadata_timeout','empty_tls_failure'):
        if k=='empty_tls_failure':assert stage=='intent'
        metadata.append(dict(event=k,slot=e['slot'],phase=phase))
        continue
    if k=='consent':
        assert stage=='closed' and e['previous']==sha(prior) and D(e['held'])==held
        phase=e['phase']
        assert phase not in phases
        plan=json.loads((root/(phase+'-plan.json')).read_bytes())
        assert plan['sha']==e['sha']==sha(secure/(phase+'.json'))
        assert D(plan['upper'])==D(e['upper'])<=D(e['limit']) and used+D(e['upper'])<=75
        route,=catalog[plan['model']]
        rates=route['pricing']
        phases[phase]=dict(n=0,sha=e['sha'],estimate=e['upper'],limit=e['limit'])
        spent=D(0)
    elif k=='intent':
        assert stage in ('consent','settled') and e['slot']==phases[phase]['n']+1
        phases[phase]['n']+=1
        row=dict(phase=phase,**{f:e[f] for f in ('model','provider','slot','sha','reserve','inputLimit','outputLimit')})
        assert row['provider']==plan['provider']==route['provider_name'] and row['model']==plan['model']
    elif k=='stop':
        assert stage=='observed' and phase=='glm-dev-72' and row['slot']==e['slot']==6 and e['why']=='id'
    elif k=='reserved_unknown':
        assert stage=='stop' and not unknown and e['sha']==row['sha'] and e['slot']==6
        assert e['checks']==2 and D(e['charge'])==D(e['debit'])==0 and D(e['reserve'])==D(row['reserve'])==D('0.509905699875')
        files=sorted(secure.glob('glm-dev-72-6.*.receipt'))
        assert len(files)==2
        for path0 in files:
            meta=json.loads(path0.read_bytes())
            assert meta['id']==gid and meta['model']==row['model'] and not meta['provider'] and not meta['usage'] and D(meta['total_cost'])==0
        assert not (secure/'glm-dev-72-6.out').exists()
        row['requestedProvider']=row.pop('provider')
        row.update(provider=None,ms=None,billed='0',debit='0',unresolved=True,exposure=row['reserve'],checks=2)
        spent+=D(row['exposure'])
        rows.append(row)
        unknown.append(row['sha'])
    elif k=='continuation':
        assert stage=='reserved_unknown' and e['phase']==phase and e['completed']==6 and e['start']==7
        assert D(e['heldNew'])==D(row['reserve'])
        metadata.append({key:e[key] for key in ('event','phase','completed','start','heldNew','reason')})
        k='settled'
    elif k=='closed':
        assert stage=='settled' and phases[phase]['n']==plan['n'] and spent==D(e['spent'])<=D(plan['upper'])
        phases[phase]['spent']=str(spent)
        used+=spent
    else:
        chain=['intent','connected','written','headers','observed','body','usage','receipt','settled']
        assert e['slot']==row['slot'] and chain.index(k)==chain.index(stage)+1
        if k=='observed' and phase=='glm-dev-72' and e['slot']==6:assert e['error'] and not e['has_id']
        if k=='headers':
            gid=e['gid']
            assert e['http']==200 and gid and gid not in ids
            ids.add(gid)
        elif k=='body':assert e['gid']==gid
        elif k=='usage':usage=e
        elif k=='receipt':
            assert e['provider_ok'] and e['model_ok']
            assert all(e[f]==usage[f] for f in ['cost','input','output','ms'])
            row.update({f:e[f] for f in ['cost','billed','debit','cached','ms','input','output']})
            bill=max(D(e[f]) for f in ('cost','billed','debit'))
            assert bill<=D(row['reserve'])
            spent+=bill
            row.update(exposure=str(bill))
        elif k=='settled':
            assert spent==D(e['spent'])
            rows.append(row)
    stage=k
assert stage=='closed' and len(ids)==len(rows)==len({r['sha'] for r in rows})
total=used+D(prev['aggregate'])
assert used<=75 and total<=250
data=dict(prior=sha(prior),source=sha(path),phases=phases,verified=len(rows)-len(unknown),heldBefore=str(held),
    priorWithin250=prev['aggregate'],includedHolds=prev['includedHolds'],newExposure=str(used),
    aggregate=str(total),availableWithin250=str(250-total),singleWrites=len(rows),retries=0,
    unresolvedNew=len(unknown),metadata=metadata,rows=rows)
with (root/'ledger.json').open('x') as out:json.dump(data,out,indent=2)
print(len(rows),used,total)
