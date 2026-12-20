"""Preserve original criteria. The external post-CI receipt can only change R22-03."""
from pathlib import Path
from collections import Counter
import csv,json,sys,subprocess
root=Path('research/r25b')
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
    if row['evidence_path'].startswith('research/r25/native/'):
        row['evidence_path']=row['evidence_path'].replace('/r25/','/r25b/')
        row['actual']=row['actual'].replace('R25.1 desktop','R25.1b desktop')
def update(ids,status,note,source):
    for k in ids.split():rows[k].update(status=status,actual=note,evidence_path=str(root/source))
result=read('independent.json')
assert result['primary']['assigned']==120 and result['compact']['assigned']==190
gate=result['primary']['routes']['indexed']
assert gate['pairs']==377 and gate['unjudged']==276
precision=recall=True
for k,kind in [('R17-10','duplicate'),('R17-11','conflict')]:
    metric=gate['live'][kind]
    p,r=metric['precision'],metric['recall']
    precision &= (p['value'] or 0)>=.95
    recall &= r['value']>=.85
    update(k,'PASS' if metric['passed'] else 'FAIL',
        f"Indexed priority plus DeepSeek on 120 pairs. {kind} precision {p['k']}/{p['n']}, recall {r['k']}/{r['n']}. Separate compact collection has retrieval losses.",'independent.json')
assert recall and not precision
update('R17-19','FAIL','Fixed known-pair precision D 30/33 and C 28/30, below .95. 276 other neighbors unjudged.','independent.json')
update('R17-20','PASS','120-pair gate only. Indexed plus model 30/30 D, 28/30 C. Lexical plus model 26/30 D, 27/30 C. Local rules alone fail. Separate compact retrieval only 7/13.','INTELLIGENCE.md')
update('R17-15 R17-16 R17-17 R17-18','BLOCKED','96 sources, 216 atoms. Owner deferred both live arms. Zero REC-Q assignments run, no human evaluations.','REVIEWERS.md')
update('R17-21','PASS','Individual approval, zero unprompted requests. Synthetic native transport checks restart, verified receipt and privacy.','native/r25b-cloud.json')
update('R20-01 R21-10','PASS','Isolated author, single freeze before retrieval, 120 assignments plus separate 12-neighbor sample, predictions sealed before labels. Runtime checked after buffer fix.','freeze.json')
update('R20-03 R20-04 R20-09','PASS','164 distinct charges matched. Rejected outputs included. REC-Q remains deferred. No call made by CI.','ledger.json')
update('R20-05','BLOCKED','Private kits and disagreement workflow verified with artificial data. No independent human ratings yet.','REVIEWERS.md')
update('R20-08','PASS','164 unique POSTs, every charge verified. Old holds including Qwen unchanged. No paid retries.','ledger.json')
update('R21-08','BLOCKED','Cost per correct D/C measured. Competitor economics and cost per useful REC-Q result not established.','ROUTERAI.md')
update('R21-11','PASS','No leaderboard claim from partial results. Competitor campaign deferred.','INTELLIGENCE.md')
perf=read('delivery-performance.json')
assert len(perf['gate'])==24 and perf['complete'] and perf['maxMedianRatio']==1.2
failed=', '.join(str(x['n'])+' '+x['metric'] for x in perf['gate'] if not x['passed'])
assert perf['passed']==(not failed)
update('R21-07','FAIL' if failed else 'PASS','45 matched sessions with empty host. 24 medians at original +20%. Above threshold — '+(failed or 'none')+'.','delivery-performance.json')
update('R22-03','BLOCKED','Local evidence recorded. Exact GitHub head and build verification required for PASS.','VERIFICATION.md')
update('R22-05','PASS','One-pair consent only, no collection upload, no scheduler or storage changes and no additional dependencies.','VERIFICATION.md')
update('R22-07','BLOCKED','Owner review of new queue, manual consent and earlier scenarios remains outstanding.','OWNER.md')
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
