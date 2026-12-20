"""Preserve original criteria. The external post-CI receipt can only change R22-03."""
from pathlib import Path
from collections import Counter
import csv,json,sys,subprocess
root=Path('research/r25c')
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
    if row['evidence_path'].startswith('research/r25b/native/'):
        row['evidence_path']=row['evidence_path'].replace('/r25b/','/r25c/')
        row['actual']=row['actual'].replace('R25.1b desktop','R25.1c desktop')
def update(ids,status,note,source):
    for k in ids.split():rows[k].update(status=status,actual=note,evidence_path=str(root/source))
result=read('independent.json')
assert result['primary']['assigned']==120 and result['dense']['assigned']==190 and result['mixed']['assigned']==210
gate=result['primary']['routes']['indexed']
assert gate['pairs']==372 and gate['unjudged']==266
precision=recall=True
for k,kind in [('R17-10','duplicate'),('R17-11','conflict')]:
    metric=gate['live'][kind]
    p,r=metric['precision'],metric['recall']
    precision &= (p['value'] or 0)>=.95
    recall &= r['value']>=.85
    update(k,'PASS' if metric['passed'] else 'FAIL',
        f"Indexed priority plus DeepSeek on 120 pairs. {kind} precision {p['k']}/{p['n']}, recall {r['k']}/{r['n']}. Both compact collections have retrieval losses.",'independent.json')
assert not recall and not precision
assert gate['live']['conflict']['passed']==False
update('R17-19','FAIL','Primary indexed precision D 28/30 and C 24/24. Precision on 266 other neighbors is unknown.','independent.json')
update('R17-20','FAIL','Indexed recall D 28/30, C 24/30. Direct D 28/30, C 26/30. Retrieval lost two conflicts.','INTELLIGENCE.md')
update('R17-15 R17-16 R17-17 R17-18','BLOCKED','96 sources, 216 atoms. Both live arms deferred. Zero REC-Q assignments run, no human evaluations.','../r25b/REVIEWERS.md')
update('R17-21','PASS','Separate approval of one pair. No hidden requests. Synthetic native transport checks restart, verified receipt and privacy.','native/r25c-cloud.json')
update('R20-01 R21-10','PASS','Independent author. Freeze before retrieval. 120 assignments sealed before labels. Two fully annotated retrieval collections. Runtime bytes verified.','freeze.json')
update('R20-03 R20-04 R20-09','PASS','256 assigned, 255 receipts and one unresolved development timeout. Invalid decisions included. No paid calls from CI.','ledger.json')
update('R20-05','BLOCKED','Private kits and disagreement workflow verified with artificial data. No independent human ratings yet.','../r25b/REVIEWERS.md')
update('R20-08','PASS','No paid retries. Unknown property 9 held in addition to prior reserves. Exposure 10.943971 RUB within 50 and 250.','ledger.json')
free=read('free.json')
assert len(free['health'])==2 and all(r[k]['tp']==8 and r[k]['fp']==r[k]['fn']==0 for r in free['health'].values() for k in ('isolated','broken'))
assert free['retrieval']['candidate-full']['nDCG10'] < free['retrieval']['miyo-full']['nDCG10']
assert read('chunk-control.json')['matches']==32 and read('chunk-pool.json')['quality']['nDCG10']<free['retrieval']['miyo-pool']['nDCG10']
update('R21-01 R21-02','BLOCKED','Free desktop operations compared. No matched paid generation or full stock campaign.','COMPETITION.md')
update('R21-05','FAIL','Engineering panel. nDCG10 native 0.597 vs Miyo CLI 0.799, controlled pools 0.769 vs 0.806. No abstention on 8 negatives. Different local models.','COMPETITION.md')
update('R21-06','PASS','Scoped engineering measurement on 32 targets. Both participants have P/R/F1 of 1 for isolated notes and broken links. Context only reports excluded.','free.json')
update('R21-08','BLOCKED','Cost per correct D/C measured. Competitor economics and cost per useful REC-Q result not established.','ROUTERAI.md')
update('R21-11','PASS','Partial free comparison. No overall rank or superiority claim.','COMPETITION.md')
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
