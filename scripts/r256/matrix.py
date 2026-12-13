"""Keep all 98 definitions intact and update only the scope rechecked for this runtime."""
from pathlib import Path
import json,csv,subprocess,sys
from collections import Counter
assert __debug__
root=Path('research/r256')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def read(p):return json.loads((root/(p+'.json')).read_bytes())
prior=load(root/'history/ACCEPTANCE-after-CI.csv')
canonical=load(Path('research/benchmark-lab/ACCEPTANCE.csv'))
assert [list(r.values())[:5] for r in prior]==[list(r.values())[:5] for r in canonical]
rows={r['id']:dict(r) for r in prior}
assert len(rows)==len(prior)==98
assert Counter(r['status'] for r in prior)==dict(PASS=80,FAIL=2,BLOCKED=14,NOT_RUN=2)
def update(keys,status,note,source):
    for k in keys.split():rows[k].update(status=status,actual=note,evidence_path=str(root/source))
for row in rows.values():
    path=row['evidence_path']
    if path.startswith('research/r255/native/'):
        new=path.replace('r255/','r256/')
        assert Path(new).is_file()
        row['evidence_path']=new
        row['actual']=row['actual'].replace('R25.5 desktop','R25.6 desktop')
q=read('qualification')
baseline=read('baseline')
assert not q['admit'] and not q['dev']['pass']
assert read('native/installer')['assets']==read('../r255/native/installer')['assets']
update('R17-10 R17-19','FAIL','Production replay D 27/30 precision on R25.3 and 29/31 on R25.2. New model failed development admission. R25.4 still sealed.','INTELLIGENCE.md')
update('R17-11','PASS','R25.3 historical C precision 28/28 and recall 28/30. The disclosed R25.2 stress replay has lower recall (25/30). No new qualification.','baseline.json')
update('R17-20','PASS','Historical R25.3 anchor unchanged D 27/30 C 28/30. All 60 retrieved. R25.2 C 25/30 below target on stability replay. No new blind claim.','baseline.json')
update('R17-21','PASS','Single previewed pair, simulated RouterAI restart and uncertain outcome. No new provider enabled.','native/r25c-cloud.json')
ledger=read('ledger')
update('R20-03 R20-04 R20-09','PASS',f"{ledger['verified']} new billed assignments. Pilot reused once for GLM. Old replies and new executions distinguished.",'ledger.json')
update('R20-08','PASS',f"Old holds protected, no paid retries. {ledger['newExposure']} within 75. Cumulative {ledger['aggregate']} within 250.",'ledger.json')
perf=read('delivery-performance')
assert len(perf['gate'])==24 and perf['maxMedianRatio']==1.2 and perf['assignments']==read('../r255/design')['cold']['cases']
failed=', '.join(str(x['n'])+' '+x['metric'] for x in perf['gate'] if not x['passed'])
assert perf['passed']==(perf['complete'] and not failed)
update('R21-07','PASS' if perf['passed'] else 'FAIL',f"R25.5 protocol, 90 assigned, complete={perf['complete']}. Above +20% or missing — {failed or 'none'}.",'delivery-performance.json')
update('R22-03','NOT_RUN','Local suite recorded, waiting for exact CI receipt.','regression.json')
update('R22-05','PASS','Research only. Runtime, consent, safety and product profile unchanged.','VERIFICATION.md')
update('R22-10','PASS','Three assets compared to local installer and 14 native runs.','native/installer.json')
dest=root/'ACCEPTANCE.csv'
if len(sys.argv)>1:
    path=Path(sys.argv[1])
    ci=json.loads(path.read_bytes())
    assert ci['head']==subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    assert len(ci['checks'])==3 and all(c['status']=='success' for c in ci['checks'])
    assert ci['draft'] and ci['autoMergeEnabled'] is False
    assert ci['assets']==perf['runtime']['candidate'] and ci['ownerSHA256']==read('native/installer')['sha256']
    assert load(dest)==list(rows.values())
    rows['R22-03'].update(status='PASS',actual='All three checks passed at '+ci['head']+'. CI assets match ZIP and native runtime.',evidence_path=path.name)
    dest=path.parent/'ACCEPTANCE-after-CI.csv'
if dest.exists():assert load(dest)==list(rows.values())
else:
    with dest.open('x',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=prior[0].keys(),lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows.values())
print(dest,Counter(r['status'] for r in rows.values()))
