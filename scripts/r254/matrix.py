"""Preserve original criteria. The external post-CI receipt can only change R22-03."""
from pathlib import Path
from collections import Counter
import csv,json,sys,subprocess
root=Path('research/r254')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def criteria(rows):return [list(r.values())[:5] for r in rows]
def read(name):return json.loads((root/name).read_bytes())
prior=load(root/'history/ACCEPTANCE-after-CI.csv')
assert criteria(prior)==criteria(load(Path('research/benchmark-lab/ACCEPTANCE.csv')))
assert Counter(r['status'] for r in prior)==dict(PASS=78,FAIL=4,BLOCKED=14,NOT_RUN=2)
rows={r['id']:dict(r) for r in prior}
assert len(rows)==len(prior)==98
for row in rows.values():
    if row['evidence_path'].startswith('research/r253/native/'):
        row['evidence_path']=row['evidence_path'].replace('/r253/','/r254/')
        row['actual']=row['actual'].replace('R25.3 desktop','R25.4 desktop')
def update(ids,status,note,source):
    for k in ids.split():rows[k].update(status=status,actual=note,evidence_path=str(root/source))
development=read('schema-outputs.json')
if development['pass']:
    gate=read('rec-score.json')['rec']['priority']
    for k,kind in [('R17-10','duplicate'),('R17-11','conflict')]:
        metric=gate[kind]
        p,r=metric['precision'],metric['recall']
        update(k,'PASS' if metric['passed'] else 'FAIL',
            f"120 assigned pairs. {kind} precision {p['k']}/{p['n']}, recall {r['k']}/{r['n']}.",'rec-score.json')
    for k,m,limit in [('R17-19','precision',.95),('R17-20','recall',.85)]:
        passed=all((gate[c][m]['value'] or 0)>=limit for c in ('duplicate','conflict'))
        update(k,'PASS' if passed else 'FAIL',f"Both classes required. Original denominators. {gate['unknown']} unknown neighbors.",'rec-score.json')
else:
    update('R17-10 R17-19','FAIL','R25.3 duplicate precision 28/32. Guard replay 27/30. Development gate failed, new control remains sealed.','INTELLIGENCE.md')
    update('R17-11','PASS','Historical R25.3 conflict precision 28/28 and recall 28/30, preserved on same-response guard replay only.','INTELLIGENCE.md')
    update('R17-20','PASS','Historical retrieval 60/60 unchanged. Guard replay D 27/30 and C 28/30. No new blind claim.','INTELLIGENCE.md')
update('R17-15 R17-16 R17-17 R17-18 R20-05','BLOCKED','REC-Q unopened, no human evaluations. Two blind AI ratings of 199 development cards are preliminary.','gen-score.json')
update('R17-21','PASS','Explicit preview and single pair. Native loopback checks restart and unknown receipt.','native/r25c-cloud.json')
update('R20-01 R21-10','PASS','Two isolated control authors. Synthetic controls locked before evaluation and no re-selection. Review disagreements retained.','PROTOCOL.md')
ledger=read('ledger.json')
update('R20-03 R20-04 R20-09','PASS',f"{ledger['verified']} new receipt-verified calls. Rejected decisions included. New and historical runs separate.",'ledger.json')
update('R20-08','PASS',f"Holds retained. No paid retries. {ledger['newExposure']} within 100, aggregate {ledger['aggregate']} within 250.",'ledger.json')
update('R21-01 R21-02','BLOCKED','Same-model instruction tests only. Human scoring and full stock series unavailable.','LEADERBOARD.md')
org=read('org-score.json')
valid=all(v['paired']['low']>=-.02 and v['physicalPaired']['low']>=-.02 and
          v['candidate']['wrong']==v['candidate']['others']==0 and
          v['candidate']['moved']==v['candidate']['byteEqual']==v['candidate']['exactUndo']==v['candidate']['consentedDiff']
          for v in org.values())
results=', '.join(f"{k} {v['candidate']['safe']} vs {v['clip-tidy']['safe']}" for k,v in org.items())
update('R21-04','PASS' if valid else 'FAIL','Correct safe Apply of 20 each, '+results+'. Two replays and one fresh transfer. See paired bounds and byte checks.','org-score.json')
ret=read('scores.json')
update('R21-05','PASS' if ret['passed'] else 'FAIL','64 topics, BGE-M3. Full 0.9215 vs Miyo 0.9026. Pool 0.9696 vs 0.9625. Lower bounds -0.00293 and -0.00614. All negative queries returned neighbors.','scores.json')
update('R21-08','BLOCKED','Actual per-decision spend and confirmed reservations. No cost per human-accepted REC-Q card.','FINANCE.md')
update('R21-09','BLOCKED','MOC, restart, protected inputs and consent verified. Complete matched competitor safety campaign still outstanding.','VERIFICATION.md')
update('R21-11','PASS','No joint leadership. Product, replay, matched models, historical data and different native scopes separate.','LEADERBOARD.md')
update('R22-04','BLOCKED','No runtime findings. Seven moderate development rows remain. No forced major upgrade.','security.json')
perf=read('delivery-performance.json')
assert len(perf['gate'])==24 and perf['complete'] and perf['maxMedianRatio']==1.2
failed=', '.join(str(x['n'])+' '+x['metric'] for x in perf['gate'] if not x['passed'])
assert perf['passed']==(not failed)
update('R21-07','FAIL' if failed else 'PASS','45 matched sessions with empty host. 24 medians at original +20%. Above threshold — '+(failed or 'none')+'.','delivery-performance.json')
update('R22-03','NOT_RUN','Local evidence recorded. Exact GitHub head and build verification required for PASS.','VERIFICATION.md')
update('R22-05','PASS','Scoped linked moves, numerical guard and search cue. Single-pair remote approval. No scheduler, storage or dependency changes.','VERIFICATION.md')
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
