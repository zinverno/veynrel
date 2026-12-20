"""Read-only, offline export. No response bodies, balances, credentials or provider IDs."""
import json, hashlib, os
from decimal import Decimal as D
from pathlib import Path
src=Path(os.environ['BASE'])/'secure'
ledger=(src/'ledger.ndjson').read_bytes()
rows=list(map(json.loads,ledger.splitlines()))
assert rows[-1]['event']=='closed'
def events(kind):return [e for e in rows if e['event']==kind]
assert [r['slot'] for r in events('written')]==list(range(1,7))
assert len({r['gid'] for r in events('headers')})==len(events('intent'))==6
assert [r['slot'] for r in events('settled')]==[2,4,5,6]
assert events('reconciled')[0]['slot']==1 and events('consent_remaining')[0]['scope']==[4,5,6]
assignments=json.loads(Path('research/r25/pilot.json').read_bytes())['bodies']
receipt=debit=exposure=D(0)
out=[]
for e,b in zip(events('intent'),assignments,strict=True):
    n=e['slot']
    assert hashlib.sha256(json.dumps(b,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()==e['sha']
    item={k:e[k] for k in ('slot','model','provider','sha','reserve')}
    if n==3:
        item.update(status='UNKNOWN',headerReceiptRUB='0.0',providerVerified=False)
        exposure+=D(e['reserve'])
    else:
        r,=[r for r in events('receipt') if r['slot']==n]
        assert r['model_ok'] and r['provider_ok'] and D(r['cost'])==D(r['billed'])
        cost,d=D(r['cost']),D(r['debit'])
        assert abs(cost-d)<D('1e-8') and max(cost,d)<=D(e['reserve'])
        assert 0<r['input']<=(4500 if n%3==0 else 1200) and 0<r['output']<=b['max_tokens']
        receipt+=cost
        debit+=d
        exposure+=max(cost,d)
        item.update({k:r[k] for k in ('cost','debit','input','output','ms')},status='RECONCILED',providerVerified=True)
    file=src/f'result-{n}.txt'
    if file.exists():item['responseSHA256']=hashlib.sha256(file.read_bytes()).hexdigest()
    out.append(item)
assert exposure==D(rows[-1]['spent'])<=D('1.51')
print(json.dumps(dict(receiptsRUB=str(receipt),debitsRUB=str(debit),heldRUB=out[2]['reserve'],exposureRUB=str(exposure),
                      priorHeldRUB=rows[0]['prior'],ledgerSHA256=hashlib.sha256(ledger).hexdigest(),slots=out),indent=2))
