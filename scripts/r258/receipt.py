"""Offline R25.8 accounting. Optional local export uses no provider credentials or network."""
from decimal import Decimal as D
from pathlib import Path
import hashlib,json,subprocess,sys
assert __debug__
root=Path('research/r258')
read=lambda p:json.loads(p.read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
prior=read(root.parent/'r256/ledger.json')
plan=read(root.parent/'r257/dry-run.json')
route,=read(root.parent/'r256/catalog.json')[plan['model']]
pricing=route['pricing']
p,c,q=map(D,(pricing[k] for k in ('prompt','input_cache_read','completion')))
inputs={r['id']:r['input'] for group in plan['cohorts'].values() for r in group}
reserve=lambda ids:sum((inputs[i]*p+256*q)*D('1.25') for i in ids)
slots=plan['pilot']
proof=root/'pilot.json'
if len(sys.argv)==2:
    secure=Path(sys.argv[1])
    raw=(secure/'ledger.ndjson').read_bytes()
    events=[json.loads(line) for line in raw.splitlines()]
    assert [r['event'] for r in events]==['consent','intent','written','headers','observed','body','usage','receipt','settled','verdict','closed']
    consent,intent,_,headers,seen,body,usage,receipt,settled,verdict,end=events
    assert headers['http']==200 and headers['gid']==body['gid'] and seen['header_equal'] and not seen['error']
    assert all(receipt[k]==usage[k] for k in ('cost','input','output','ms'))
    assert consent['previous']==prior['source'] and consent['sha']==sha((secure/'queue.json').read_bytes())
    assert D(end['balance'])==D((secure/'1.intent').read_text())-D(receipt['debit'])>=D(consent['held'])
    assert settled['spent']==end['spent'] and end['gate']==verdict['gate']=='stop-dense'
    rows=read(secure/'five.json')
    assert len(rows)==1 and rows[0]['hash']==intent['sha'] and rows[0]['usable']==usage['usable']
    assert all(rows[0][k]==v for k,v in read(secure/'1.out').items())
    outcome=json.loads(subprocess.check_output(['node','scripts/r258/pilot.mjs','score'],input=json.dumps(rows).encode()))
    assert all(verdict[k]==v for k,v in outcome['details'][0].items() if k!='previous')
    result=dict(consent=consent,intent=intent,receipt=receipt,spent=end['spent'],source=sha(raw),
        tariffs=pricing,firstFive=str(reserve(slots[:5])),pilot=str(reserve(slots)),development=str(reserve(inputs)),
        protected=consent['held'],aggregate=str(D(prior['aggregate'])+D(end['spent'])),attempts=1,retries=0,
        verified=1,unknown=0,rows=rows,outcome=outcome)
    with proof.open('x') as out:json.dump(result,out,indent=2);out.write('\n')
data=read(proof)
r=data['receipt']
a=data['intent']
assert data['tariffs']==pricing and a['model']==plan['model'] and a['provider']==plan['route']
assert data['consent']['previous']==prior['source'] and a['sha']==data['rows'][0]['hash']
assert len(data['rows'])==data['attempts']==data['verified']==1 and data['unknown']==data['retries']==0
assert 0<=r['cached']<=r['input']<=a['inputLimit']==inputs[slots[0]]
assert 0<r['output']<=a['outputLimit']==256 and r['model_ok'] and r['provider_ok']
cost=(r['input']-r['cached'])*p+r['cached']*c+r['output']*q
amounts=[D(r[k]) for k in ['cost','billed','debit']]
assert all(abs(x-cost)<=D('1e-8') for x in amounts)
assert max(amounts)==D(data['spent'])<=D(a['reserve'])==reserve(slots[:1])
assert reserve(slots[:5])==D(data['firstFive'])==D(data['consent']['upper'])
assert reserve(slots)==D(data['pilot'])<=10 and reserve(inputs)==D(data['development'])
assert D(data['protected'])==D(prior['heldBefore'])+D('0.509905699875')+D('0.488594601495')
assert D(data['aggregate'])==D(prior['aggregate'])+max(amounts)<=D(prior['aggregate'])+75<=250
assert reserve(inputs)-reserve(slots)>75
assert data['outcome']['gate']=='stop-dense' and data['outcome']['details'][0]['id']==slots[0]
check=json.loads(data['rows'][0]['content'])['check']
assert check[:5]==[data['rows'][0]['ticket']]+['same']*4
assert check[10:]==[[f'{side}.{field}.0.0'] for side in range(2) for field in range(2)]
assert check[5:10]==['yes','yes','fixed','exclusive','no']
subprocess.run(['node','scripts/r258/pilot.mjs'],check=True)
print('Exposure, remaining within 250, remaining development reserve:',data['aggregate'],250-D(data['aggregate']),reserve(inputs)-reserve(slots))
