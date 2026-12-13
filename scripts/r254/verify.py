"""Recompute the disclosed comparisons without a key, a network call or a new sample."""
from pathlib import Path
from decimal import Decimal
import csv,hashlib,importlib.util,json,subprocess
import ratings,score
assert __debug__
root=Path("research/r254")
def read(name):return json.loads((root/(name+".json")).read_bytes())
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def load(path):
    with path.open(encoding="utf-8-sig",newline="") as f:return list(csv.DictReader(f))
def org_score():
    spec=importlib.util.spec_from_file_location('organization',Path(__file__).with_name('score-org.py'))
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module.score()
for line in (root/'freeze-ret.sha256').read_text().splitlines():
    digest,name=line.split()
    assert sha(Path(name))==digest
for name,digest in read('panel/ret-seal')['files'].items():
    assert sha(root/'panel'/name)==digest
assert score.search()==read('scores')
assert ratings.result==read('gen-score')
assert org_score()==read('org-score')
subprocess.run(['node','scripts/r254/replay.mjs'],check=True)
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
        cost=max(Decimal(r[k]) for k in ('debit','cost','billed'))
        assert Decimal(r['exposure'])==cost<=Decimal(r['reserve'])
        used+=cost
    assert used==Decimal(config['spent'])<=Decimal(plan['upper'])
    total+=used
assert total==Decimal(ledger['newExposure'])<=100
assert total+Decimal(ledger['priorWithin250'])==Decimal(ledger['aggregate'])<=250
assert ledger['priorWithin250']==read('../r253/ledger')['aggregate']
assert ledger['prior']==read('../r253/ledger')['source']['ledger']
assert Decimal(ledger['heldBefore'])==Decimal('37.35791214077125')+sum(map(Decimal,ledger['includedHolds']))
old=load(root/'history/ACCEPTANCE-after-CI.csv')
new=load(root/'ACCEPTANCE.csv')
assert len(old)==len(new)==len({r['id'] for r in new})==98
for a,b in zip(old,new,strict=True):
    assert list(a.values())[:5]==list(b.values())[:5] and Path(b['evidence_path']).is_file()
subprocess.run(['python3','-B','scripts/r254/delivery.py'],check=True)
print("Reconciled",len(rows),"receipts and all 98 original criteria")
