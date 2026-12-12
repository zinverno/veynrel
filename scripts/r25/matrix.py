"""Preserve original criteria. The external post-CI receipt can only change R22-03."""
from pathlib import Path
from collections import Counter
import csv,json,sys,subprocess
root=Path('research/r25')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def criteria(rows):return [list(r.values())[:5] for r in rows]
def read(name):return json.loads((root/name).read_bytes())
prior=load(root/'history/ACCEPTANCE-after-CI.csv')
assert criteria(prior)==criteria(load(Path('research/benchmark-lab/ACCEPTANCE.csv')))
assert Counter(r['status'] for r in prior)==dict(PASS=75,FAIL=4,BLOCKED=17,NOT_RUN=2)
rows={r['id']:dict(r) for r in prior}
assert len(rows)==len(prior)==98
for row in rows.values():
    if row['evidence_path'].startswith('research/r24/native/'):
        row['evidence_path']=row['evidence_path'].replace('/r24/','/r25/')
        row['actual']=row['actual'].replace('R24 desktop','R25.1 desktop')
def update(ids,status,note,source):
    for k in ids.split():rows[k].update(status=status,actual=note,evidence_path=str(root/source))
result=read('independent.json')
assert result['assigned']==120 and result['admitted']==240 and result['paidRequests']==0
for k,kind in [('R17-10','duplicate'),('R17-11','conflict')]:
    metric=result['byClass'][kind]
    assert not metric['routed']['passes']
    update(k,'FAIL',f"Local {kind}. Retrieved {metric['retrieved']['k']}/30. Correct supplied {metric['supplied']['recall']['k']}/30, routed {metric['routed']['recall']['k']}/30. No live holdout.",'independent.json')
update('R17-19','FAIL','D precision 6/6 literal matches. C undefined with zero predicted conflicts. Previous FAIL retained. 1137 unjudged neighbors.','independent.json')
update('R17-20','FAIL','Local routed recall 6/30 D, 0/30 C. Mixed-language misses retained. Live pilot insufficient for acceptance.','INTELLIGENCE.md')
update('R17-15 R17-16 R17-17 R17-18','BLOCKED','96 sources, 216 atoms, two configurations assigned. No authorized REC-Q sends, independent human ratings or adjudication.','REVIEWERS.md')
update('R17-21','PASS','Isolated native fixture. No implicit traffic, one previewed POST per confirmation, no replay after restart.','native/r25-cloud.json')
update('R20-05','BLOCKED','Two opaque orders and disagreement handling prepared. No human ratings.','REVIEWERS.md')
update('R20-08','PASS','Six unique attempts, five reconciled. One full reservation retained. Previous reserves preserved. No retry.','ledger.json')
update('R21-01 R21-02 R21-04 R21-05 R21-06','BLOCKED','New inputs and two-series protocol prepared. No fresh matched competitor ranking.','R25_2.md')
update('R21-08','BLOCKED','Six-slot technical pilot only. No comparative cost per useful outcome.','ROUTERAI.md')
update('R21-10','PASS','Separate author, one frozen offline run. Predictions saved before labels. No post-test fitting.','control-freeze.json')
perf=read('delivery-performance.json')
assert len(perf['gate'])==24 and perf['complete'] and perf['maxMedianRatio']==1.2
failed=', '.join(str(x['n'])+' '+x['metric'] for x in perf['gate'] if not x['passed'])
assert perf['passed']==(not failed)
update('R21-07','FAIL' if failed else 'PASS','45 matched sessions with empty host. 24 medians at original +20%. Above threshold — '+(failed or 'none')+'.','delivery-performance.json')
update('R22-03','BLOCKED','Local evidence recorded. Exact GitHub head and build verification required for PASS.','VERIFICATION.md')
update('R22-05','PASS','One-pair consent only, no collection upload, no scheduler or storage changes and no additional dependencies.','VERIFICATION.md')
update('R22-07','BLOCKED','Prior owner scenarios and the additional R25.1 decisions are outstanding.','OWNER.md')
update('R22-09','PASS','Original definitions and history retained. NO_GO. No safety waiver or leadership claim.','VERIFICATION.md')
update('R22-10','PASS','Three review assets checked against 14 native receipts and pinned benchmark runtime.','native/installer.json')
dest=root/'ACCEPTANCE.csv'
if len(sys.argv)>1:
    path=Path(sys.argv[1])
    ci=json.loads(path.read_bytes())
    assert ci['head']==subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    assert len(ci['checks'])==3 and all(c['status']=='success' for c in ci['checks'])
    assert ci['assets']==perf['runtime']['candidate'] and ci['ownerSHA256']==read('native/installer.json')['sha256']
    assert load(dest)==list(rows.values())
    rows['R22-03'].update(status='PASS',actual='All three checks passed at '+ci['head']+'. CI assets match ZIP and native runtime.',evidence_path=path.name)
    dest=path.parent/'ACCEPTANCE-after-CI.csv'
assert criteria(prior)==criteria(rows.values())
for row in rows.values():
    p=Path(row['evidence_path'])
    assert row['actual'] and (p.is_file() or (dest.parent/p).is_file()),row['id']
with dest.open('x',encoding='utf8',newline='') as handle:
    writer=csv.DictWriter(handle,fieldnames=list(prior[0]),lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows.values())
print(dest,Counter(r['status'] for r in rows.values()))
