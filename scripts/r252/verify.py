"""Recompute all scored panels offline, never opening accounts or modifying published observations."""
from decimal import Decimal
import hashlib,json,subprocess,sys,tempfile,shutil
from pathlib import Path
from metrics import evaluate
from health_metrics import health

if not __debug__:raise SystemExit('Do not disable assertions')
here=Path(__file__).resolve().parent
repo=here.parents[1]
lab=repo/'research/r252'
def read(name):return json.loads((lab/(name+'.json')).read_bytes())
freeze=read('freeze')
if '--history' in sys.argv:
    for name,digest in freeze['files'].items():
        raw=subprocess.check_output(['git','show',freeze['head']+':'+name],cwd=repo)
        assert hashlib.sha256(raw).hexdigest()==digest,name
x=read('development-search')
results={}
for model,arms in x['ranks'].items():
    results[model]={}
    for arm,methods in arms.items():
        queries=x['inputs'][arm]['queries']
        truth={r['id']:r['grades'] for r in queries}
        results[model][arm]={}
        for method,ranks in methods.items():
            rows=[dict(id=q['id'],paths=[x['paths'][i] for i in rank]) for q,rank in zip(queries,ranks,strict=True)]
            results[model][arm][method]=evaluate(rows,truth)[0]
assert results==read('ablation')
for arm,record in read('health').items():assert health(read('other')['free-HLT-'+arm],lab)==record
ledger=read('ledger')
rows=ledger['rows']
assert len(rows)==len({(r['phase'],r['slot']) for r in rows})==ledger['verified']==205
assert ledger['unresolvedNew']==ledger['retries']==0
for row in rows:
    assert max(Decimal(row[k]) for k in ('debit','cost','billed'))==Decimal(row['exposure'])<=Decimal(row['reserve'])
total=Decimal(0)
for phase,info in ledger['phases'].items():
    sample=[r for r in rows if r['phase']==phase]
    assert len(sample)==info['n']
    spent=sum(Decimal(r['exposure']) for r in sample)
    assert spent==Decimal(info['spent'])<=Decimal(info['limit'])
    total+=spent
assert total==Decimal(ledger['newExposure'])<=100
assert total+Decimal(ledger['priorWithin250'])==Decimal(ledger['aggregate'])<=250
with tempfile.TemporaryDirectory() as work:
    dest=Path(work)/'research/r252'
    shutil.copytree(lab,dest,ignore=shutil.ignore_patterns('independent.json','search.json','native','history'))
    for track,metric in [('rec','independent'),('ret','search')]:
        subprocess.run([sys.executable,'-B',here/'score.py',track],cwd=work,check=True)
        assert json.loads((dest/(metric+'.json')).read_bytes())==read(metric)
print('Development, Health, REC-A, RET, receipts verified offline.',total,'RUB')
