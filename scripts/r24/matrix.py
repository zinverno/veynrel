"""Carry forward the original criteria. Only a separate, verified receipt can close the CI row."""
import csv, json, sys, subprocess
from collections import Counter
from pathlib import Path

directory=Path('research/r24')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))

previous=load(directory/'history/ACCEPTANCE-after-CI.csv')
def definitions(table):
    return [list(row.values())[:5] for row in table]

assert definitions(previous)==definitions(load(Path('research/benchmark-lab/ACCEPTANCE.csv')))
rows={r['id']:r.copy() for r in previous}
assert len(rows)==len(previous)==98
assert Counter(r['status'] for r in previous)==dict(PASS=64,FAIL=4,BLOCKED=26,NOT_RUN=4)
for r in rows.values():
    if r['evidence_path'].startswith('research/r23/native/'):
        r['evidence_path']=r['evidence_path'].replace('/r23/','/r24/')
        r['actual']=r['actual'].replace('R23 desktop','R24 desktop')

def setrow(ids,status,note,source):
    for k in ids.split():
        rows[k].update(status=status,actual=note,evidence_path=source)

def evidence(ids,note,source):
    setrow(ids,'PASS',note,str(directory/source))

result=json.loads((directory/'independent.json').read_text())
assert result['pairs']==120 and result['admitted']==result['cards']==240
for kind,counts in [('duplicate',(25,0,1)),('conflict',(27,1,0))]:
    for step in ['provided','routed']:
        metric=result[step]['metrics'][kind]
        assert (result['candidates']['recall'][kind]['k'],metric['tp'],metric['fp'])==counts
        assert metric['tp']+metric['fn']==30 and not metric['pass']
setrow('R17-10 R17-11 R17-20','FAIL','One independent panel. Retrieved 25/30 duplicates and 27/30 conflicts. Correct among supplied and routed pairs respectively 0/30 duplicates and 1/30 conflicts. Manual review only.','research/r24/independent.json')
setrow('R17-19','FAIL','Duplicate precision 0/1 and conflict precision 1/1. One assignment per class predicted positive. Fails the per-class target.','research/r24/independent.json')
evidence('R17-21','No implicit model calls in desktop traces. Explicit local comparison matched one preview. Separate RouterAI authorization tested with simulated transport only.','native/semantic-floating-recall-pair.json')
evidence('R18-03 R18-04','Segmented opt-in v5. Verified roots, hashes, prior and confirmed copies. Fault injection includes partial pages, interrupted publication and stale snapshots. No power-loss or distributed lock claim.','STORAGE.md')
evidence('R18-06','Restart, exact inverse and rejection of repeat operations. Native restart at 100k retained N+2 events after undo.','native/r24-100000.json')
evidence('R18-08','Versioned event export with adjustment chain. JSON validation and deduplication preview only. Separate text import creates new schedules.','STORAGE.md')
evidence('R18-09 R18-10','Validated learning and relearning steps. Quotas and active day/session minutes gate presentation without moving due dates. UTC daily limits.','FSRS.md')
evidence('R18-11','Explicit preview and acceptance, followed by application restart and exact rollback of policy and dates. Requires segmented history.','native/r24-workshop.json')
evidence('R18-12','Opt-in local fitting, insufficient history blocked natively. Future grades require explicit confirmation of eligible weights.','FSRS.md')
evidence('R18-13','MIT historical Anki log, one participant. Chronological training/validation/test. Scored before each outcome. 2704/1288/1337 eligible predictions.','fsrs-history.json')
evidence('R18-14','Kept fixed FSRS-6 by the original fallback rule. Held-out log loss 0.451457 fixed and 0.452002 fitted. No superiority or human retention claim.','FSRS.md')
evidence('R18-15','7/30/90 days. Actual scheduled counts shown separately from nine paths with explicit assumptions, caps and rest days.','native/r24-workshop.json')
evidence('R18-18','Real product persistence for 100k grades and native open/grade/restart/undo at 10k, 50k, 100k. Bounded normal IO in segmented mode. Full audit linear. Legacy event cap preserved.','STORAGE.md')
evidence('R19-10 R19-13','Two senses and three independent schedules, contextual variants, preview and repeat protection, local CSV round trip, plain Anki text and Undo. No APKG, media or foreign schedules.','PORTABILITY.md')
setrow('R19-14','BLOCKED','Real keyboard, reveal and focus scenarios exist. Full keyboard and reduced-motion coverage across new controls unverified.','review/R24_OWNER_REVIEW.md')
evidence('R21-03','Independent reference parity and measured historical prediction reported separately. Single-user fixed vs fitted replay and projected workload. No human or external scheduler ranking.','FSRS.md')
perf=json.loads((directory/'delivery-performance.json').read_text())
assert len(perf['gate'])==24 and perf['complete'] and perf['maxMedianRatio']==1.2
failed=', '.join(str(x['n'])+' '+x['metric'] for x in perf['gate'] if not x['passed'])
assert perf['passed']==(not failed)
setrow('R21-07','FAIL' if failed else 'PASS','45 matched processes including empty host. All 24 critical medians tested at original +20%. Above threshold — '+(failed or 'none')+'.','research/r24/delivery-performance.json')
evidence('R21-10','Separate pre-frozen pair and historical protocols. Independent author, single scoring, no refitting. All misses retained. No inter-rater agreement claim.','INTELLIGENCE.md')
evidence('R22-01','Production source tree, three install bytes and lockfile pinned. Later changes limited to evidence and documentation.','native/installer.json')
setrow('R22-03','BLOCKED','Local regression recorded separately. Exact GitHub head and build verification required for PASS.','research/r24/VERIFICATION.md')
evidence('R22-05','Targeted Recall integration with local operation and explicit model consent. No automated merges, model sends or new runtime dependency.','VERIFICATION.md')
setrow('R22-07','BLOCKED','Original 22 scenarios and additional R23/R24 owner checks awaiting decisions.','review/R24_OWNER_REVIEW.md')
evidence('R22-09','Original 98 definitions and prior results retained. NO_GO. No safety waiver or leadership claim.','VERIFICATION.md')
evidence('R22-10','Three-asset review archive verified against twelve isolated desktop receipts and benchmarked runtime.','native/installer.json')

dest=directory/'ACCEPTANCE.csv'
if len(sys.argv)>1:
    receipt=Path(sys.argv[1])
    ci=json.loads(receipt.read_text())
    assert ci['head']==subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    assert len(ci['checks'])==3 and all(c['status']=='success' for c in ci['checks'])
    assert ci['assets']==perf['runtime']['candidate'] and ci['ownerSHA256']==json.loads((directory/'native/installer.json').read_text())['sha256']
    assert load(dest)==list(rows.values())
    setrow('R22-03','PASS','Three GitHub checks passed at '+ci['head']+'. CI assets match installer and native tests.',receipt.name)
    dest=receipt.parent/'ACCEPTANCE-after-CI.csv'

for old,new in zip(previous,rows.values(),strict=True):
    assert list(old.values())[:5]==list(new.values())[:5]
    assert new['actual'] and (Path(new['evidence_path']).is_file() or (dest.parent/new['evidence_path']).is_file()),new['id']
with dest.open('x',encoding='utf8',newline='') as handle:
    writer=csv.DictWriter(handle,fieldnames=list(previous[0]),lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows.values())
print(dest,Counter(r['status'] for r in rows.values()))
