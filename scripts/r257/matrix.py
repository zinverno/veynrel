"""Preserve all original criteria and the exact prior CI scope."""
import csv,sys
from collections import Counter
from pathlib import Path
from aa import root,read
assert __debug__
def rows(p):
    with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
old=rows(root/'history/ACCEPTANCE-after-CI.csv')
canonical=rows(Path('research/benchmark-lab/ACCEPTANCE.csv'))
assert len(old)==len({r['id'] for r in old})==98
assert [list(r.values())[:5] for r in old]==[list(r.values())[:5] for r in canonical]
assert Counter(r['status'] for r in old)==dict(PASS=79,FAIL=3,BLOCKED=14,NOT_RUN=2)
updated={r['id']:dict(r) for r in old}
def note(key,actual,proof):
    updated[key].update(actual=actual,evidence_path=str(root/proof))
q=read(root/'summary.json')
a=read(root/'aa.json')
ci=read(root/'history/R25.6-CI.json')
assert not q['admit'] and q['newContractObserved']==0
assert all(x['status']=='success' for x in ci['checks']) and len(ci['checks'])==3
assert ci['assets']==read(root/'observations.json')['manifest']['assets']
for key in ('R17-10','R17-19'):
    note(key,'R25.3 D precision 27/30, R25.2 29/31. Addressed evidence was tested structurally only. No replacement qualified. R25.4 sealed.','INTELLIGENCE.md')
note('R21-07',f"Historical R25.5 PASS and R25.6 FAIL at 1k and 5k preserved. Identical builds A/A, {90-len(a['failed'])}/90 complete. No new product comparison.",'PERFORMANCE.md')
note('R22-03',f"Historical CI only at {ci['head']}, all three checks passed. Same production bytes, no new CI claim for R25.7 research.",'history/R25.6-CI.json')
note('R20-08','R25.7 offline, 0 RUB, no dispatch or change to balances and holds by this study. R25.6 cumulative exposure remains the historical reference.','RESULT.md')
result=list(updated.values())
assert [r['status'] for r in result]==[r['status'] for r in old]
assert all(Path(r['evidence_path']).is_file() for r in result)
path=root/'ACCEPTANCE.csv'
if sys.argv[1:]==['save']:
    with path.open('x',encoding='utf-8-sig',newline='') as f:
        out=csv.DictWriter(f,fieldnames=old[0].keys(),lineterminator='\n')
        out.writeheader()
        out.writerows(result)
assert rows(path)==result
print(len(old),Counter(r['status'] for r in result))
