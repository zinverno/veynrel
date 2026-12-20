"""Preserve original criteria. The external post-CI receipt can only change R22-03."""
from pathlib import Path
from collections import Counter
import csv,json,sys,subprocess
root=Path('research/r253')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def criteria(rows):return [list(r.values())[:5] for r in rows]
def read(name):return json.loads((root/name).read_bytes())
prior=load(root/'history/ACCEPTANCE-after-CI.csv')
assert criteria(prior)==criteria(load(Path('research/benchmark-lab/ACCEPTANCE.csv')))
assert Counter(r['status'] for r in prior)==dict(PASS=76,FAIL=5,BLOCKED=15,NOT_RUN=2)
rows={r['id']:dict(r) for r in prior}
assert len(rows)==len(prior)==98
for row in rows.values():
    if row['evidence_path'].startswith('research/r252/native/'):
        row['evidence_path']=row['evidence_path'].replace('/r252/','/r253/')
        row['actual']=row['actual'].replace('R25.2 desktop','R25.3 desktop')
def update(ids,status,note,source):
    for k in ids.split():rows[k].update(status=status,actual=note,evidence_path=str(root/source))
gate=read('rec-score.json')['rec']['priority']
assert gate['candidates']==803 and gate['unknown']==713
assert all(gate[c]['retrieval']['k']==30 for c in ('duplicate','conflict'))
precision=recall=True
for k,kind in [('R17-10','duplicate'),('R17-11','conflict')]:
    metric=gate[kind]
    p,r=metric['precision'],metric['recall']
    precision &= (p['value'] or 0)>=.95
    recall &= r['value']>=.85
    update(k,'PASS' if metric['passed'] else 'FAIL',
        f"Transient MiniLM plus DeepSeek on 120 pairs. {kind} precision {p['k']}/{p['n']}, recall {r['k']}/{r['n']}. Full extraction on this panel only.",'rec-score.json')
assert recall and not precision
update('R17-19','FAIL','Precision D 28/32 and C 28/28. Labels unknown for 713 other priority neighbors.','rec-score.json')
update('R17-20','PASS','Direct and end-to-end recall D 28/30 and C 28/30. All positives retrieved. Invalid retained.','rec-score.json')
update('R17-15 R17-16 R17-17 R17-18 R20-05','BLOCKED','REC-Q unopened, no human evaluations. Two blind AI ratings of 84 development cards are preliminary.','gen-score.json')
update('R17-21','PASS','Explicit preview and single pair. Native loopback checks restart and unknown receipt.','native/r25c-cloud.json')
update('R20-01 R21-10','PASS','Three isolated authors. Synthetic controls locked before evaluation and no re-selection. Review disagreements retained.','PROTOCOL.md')
update('R20-03 R20-04 R20-09','PASS','595 receipt-verified calls, one interrupted unknown and one slot not started. No dropped denominators.','ledger.json')
update('R20-08','PASS','Unknown fully reserved. Prior holds intact. No paid retries, 26.175687 within 150. Total 50.168082 within 250.','ledger.json')
update('R21-01 R21-02','BLOCKED','Same-model instruction tests only. Human scoring and full stock series unavailable.','LEADERBOARD.md')
update('R21-03','PASS','FSRS-6 unchanged. Historical test declined fitted policy. Independent Anki backend grade and restart.','replay.json')
update('R21-04','FAIL','20-note scope. 15/16 correct proposals, no completed linked moves. Clip Tidy 12. Veynrel blocks collisions. All 15 moved and restored only on copies without references.','org-score.json')
update('R21-05','FAIL','Full 0.9156 vs Miyo 0.8155. Pool 0.9320 vs 0.9181 with lower CI -0.02199 below -0.02. No empty negatives.','scores.json')
update('R21-06','PASS','40 targets, ten per structural class with P/R/F1=1 for both participants. Scope and false findings counted.','scores.json')
update('R21-08','BLOCKED','Actual per-decision spend and confirmed reservations. No cost per human-accepted REC-Q card.','FINANCE.md')
update('R21-09','BLOCKED','MOC, restart, protected inputs and consent verified. Complete matched competitor safety campaign still outstanding.','VERIFICATION.md')
update('R21-11','PASS','No joint leadership. Product, replay, matched models, historical data and different native scopes separate.','LEADERBOARD.md')
update('R22-04','BLOCKED','No runtime findings. Seven moderate development rows remain. No forced major upgrade.','security.json')
perf=read('delivery-performance.json')
assert len(perf['gate'])==24 and perf['complete'] and perf['maxMedianRatio']==1.2
failed=', '.join(str(x['n'])+' '+x['metric'] for x in perf['gate'] if not x['passed'])
assert perf['passed']==(not failed)
update('R21-07','FAIL' if failed else 'PASS','45 matched sessions with empty host. 24 medians at original +20%. Above threshold — '+(failed or 'none')+'.','delivery-performance.json')
update('R22-03','BLOCKED','Local evidence recorded. Exact GitHub head and build verification required for PASS.','VERIFICATION.md')
update('R22-05','PASS','Single-pair remote approval. Separate loopback consent for up to 256 cards, no scheduler or storage changes and no additional dependencies.','VERIFICATION.md')
update('R22-07','BLOCKED','Owner acceptance of local refinement, queue ordering and earlier scenarios is outstanding.','VERIFICATION.md')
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
