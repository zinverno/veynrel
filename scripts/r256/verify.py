"""Public offline checks. Does not read the credential store, hidden panels or paid API."""
from pathlib import Path
import csv,hashlib,json,runpy,subprocess,tempfile
assert __debug__
root=Path('research/r256')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def run(*cmd):subprocess.run(cmd,check=True)
run('node','scripts/r256/diagnose.mjs')
run('node','scripts/r256/requests.mjs')
run('node_modules/.bin/vitest','run','scripts/r256/classify.test.mjs','scripts/r255/decision.test.mjs','recallPairCloud.test.ts','recall/pairAdvice.test.ts')
for p in ['verify-cost','selection','score','qualify','matrix']:
    run('python3','-B','scripts/r256/'+p+'.py')
ledger=read('ledger')
for checkpoint,n in [('pilot-ledger',48),('dev-ledger',144)]:
    run('python3','-B','scripts/r256/verify-cost.py',checkpoint)
    early=read(checkpoint)
    assert early['rows']==ledger['rows'][:n]
    assert early['phases']=={k:ledger['phases'][k] for k in early['phases']}
assert not read('qualification')['admit']
assert set(ledger['phases'])=={'glm-pilot-0','kimi-pilot-0'}|{f'glm-{stage}-{start}' for stage in ['dev','stability','dense'] for start in range(0,96 if stage=='dev' else 120,24)}
for row in ledger['phases']:
    if '-pilot-' in row:assert all(r['finish']=='stop' for r in read(row+'-responses'))
routes=read('routes')
transient=read('../r252/card-routes')['rec-cards']['routes']
assert routes['all']==sorted(k for k,v in transient.items() if v.get('transient'))
assert set(routes['priority'])<=set(routes['all']) and len(set(routes['priority']))==877
for panel in ['dev','stability','dense']:
    archived=read('baseline')[panel]
    chosen=read('qualification')[panel]
    for scope in ['direct','priority','all']:
        for field in ['known','unknown']:
            assert archived[scope][field]==chosen[scope][field]
        for label in ['duplicate','conflict']:
            assert archived[scope][label]['retrieved']==chosen[scope][label]['retrieved']
registration=read('regression')
assert registration['delaySHA256']==sha(root/'delays.json') and registration['mediaSHA256']==sha(root/'native/media.json')
assert not any(registration['logExits'].values())
for d in read('delays'):
    assert d['artifacts']==registration['runtime'] and d['converged']['disk'] and d['converged']['editor'] and d['converged']['active']==0
    assert [r['active'] for r in d['imports']]==[2,3,1] and all(r['confirmed'] and r['onDisk'] and r['clicks']==1 for r in d['imports'])
perf=read('delivery-performance')
driver=runpy.run_path('scripts/r255/scale.py')
assert perf['assignments']==read('../r255/design')['cold']['cases']
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    record={k:perf[k] for k in ('runId','assignments','runtime','budgetRUB','head','adapters','critical','maxMedianRatio')}
    (folder/'run.json').write_text(json.dumps(record))
    for r in perf['attempts']:
        assert Path(r['case']).name==r['case']
        with (folder/(r['case']+'.json')).open('x') as out:json.dump(r,out)
    driver['collect'](folder,folder/'out.json')
    assert json.loads((folder/'out.json').read_bytes())==perf
run('python3','-B','scripts/r256/delivery.py')
with (root/'ACCEPTANCE.csv').open(encoding='utf-8-sig',newline='') as f:
    rows=list(csv.DictReader(f))
assert len(rows)==98 and all(Path(r['evidence_path']).is_file() for r in rows)
print('Verified measurements, charges, receipts, 98 definitions and runtime archive')
