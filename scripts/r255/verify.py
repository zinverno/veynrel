"""Recompute the disclosed comparisons without a key, a network call or a new sample."""
from pathlib import Path
from decimal import Decimal
import csv,hashlib,json,subprocess,runpy,tempfile
import ratings
subprocess.run(['node','scripts/r255/baseline.mjs'],check=True)
assert __debug__
root=Path("research/r255")
def read(name):return json.loads((root/(name+".json")).read_bytes())
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def load(path):
    with path.open(encoding="utf-8-sig",newline="") as f:return list(csv.DictReader(f))
subprocess.run(['node_modules/.bin/vitest','run','scripts/r255/decision.test.mjs'],check=True)
for check in ['score-org.py','score-rec.py','uncertainty.py']:
    subprocess.run(['python3','-B','scripts/r255/'+check],check=True)
assert ratings.result==read('gen-score')
for name,digest in read('panel/seal')['files'].items():assert sha(root/'panel'/name)==digest
ledger=read('ledger')
rows=ledger['rows']
assert len(rows)==len({x['sha'] for x in rows})==ledger['verified']
assert not ledger['retries'] and not ledger['unresolvedNew']
total=Decimal(0)
for phase,config in ledger['phases'].items():
    plan=read(phase+'-plan')
    rr=[x for x in rows if x['phase']==phase]
    assert [r['slot'] for r in rr]==list(range(1,plan['n']+1))
    assert config['n']==len(rr) and config['sha']==plan['sha']
    assert total+Decimal(plan['upper'])<=100
    used=Decimal(0)
    for r in rr:
        assert r['provider']==plan['provider'] and r['model']==plan['model']
        assert 0<r['input']<=r['inputLimit']<=plan['maxInput'] and 0<r['output']<=r['outputLimit']<=plan['maxOutput']
        if r.get('missingBody'):
            assert phase=='org0' and r['slot']==25 and r['cost'] is None and r['ms'] is None
        cost=max(Decimal(r[k]) for k in ('debit','cost','billed') if r[k] is not None)
        assert Decimal(r['exposure'])==cost<=Decimal(r['reserve'])
        used+=cost
    assert used==Decimal(config['spent'])<=Decimal(plan['upper'])
    total+=used
assert total==Decimal(ledger['newExposure'])<=100
assert total+Decimal(ledger['priorWithin250'])==Decimal(ledger['aggregate'])<=250
assert ledger['priorWithin250']==read('../r254/ledger')['aggregate']
assert ledger['prior']==read('../r254/ledger')['source']
assert Decimal(ledger['heldBefore'])==Decimal('37.35791214077125')+sum(map(Decimal,ledger['includedHolds']))
old=load(root/'history/ACCEPTANCE-after-CI.csv')
new=load(root/'ACCEPTANCE.csv')
assert len(old)==len(new)==len({r['id'] for r in new})==98
for a,b in zip(old,new,strict=True):
    assert list(a.values())[:5]==list(b.values())[:5] and Path(b['evidence_path']).is_file()
data=read('delivery-performance')
driver=runpy.run_path('scripts/r255/scale.py')
assert data['assignments']==read('design')['cold']['cases']
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    record={k:data[k] for k in ('runId','assignments','runtime','budgetRUB','head','adapters','critical','maxMedianRatio')}
    (folder/'run.json').write_text(json.dumps(record))
    for row in data['attempts']:
        assert row['case'].startswith(record['runId']+'-') and Path(row['case']).name==row['case']
        with (folder/(row['case']+'.json')).open('x') as out:json.dump(row,out)
    result=folder/'checked.json'
    driver['collect'](folder,result)
    assert json.loads(result.read_bytes())==data
assert len(rows)==612 and ledger['missingBodies']==1 and sum(bool(r.get('missingBody')) for r in rows)==1
assert read('org0-outputs')[12]['reason']=='missing-body'
subprocess.run(['python3','-B','scripts/r255/delivery.py'],check=True)
print("Reconciled",len(rows),"receipts and all 98 original criteria")
