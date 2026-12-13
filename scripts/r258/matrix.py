"""Reproduce the tracked pre-CI matrix or a separate exact-HEAD receipt based update."""
from collections import Counter
import csv,json,subprocess,sys
from pathlib import Path
assert __debug__
root=Path('research/r258')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:return list(csv.DictReader(f))
def read(p):return json.loads(p.read_bytes())
def definitions(rows):return [list(r.values())[:5] for r in rows]
old=load(root.parent/'r257/ACCEPTANCE.csv')
assert definitions(old)==definitions(load(root.parent/'benchmark-lab/ACCEPTANCE.csv'))
rows={r['id']:dict(r) for r in old}
assert len(rows)==len(old)==98
assert Counter(r['status'] for r in old)==dict(PASS=79,FAIL=3,BLOCKED=14,NOT_RUN=2)
def note(keys,proof,actual):
    for k in keys.split():rows[k].update(actual=actual,evidence_path=str(root/proof))
pilot=read(root/'pilot.json')
installer=read(root/'installer.json')
assert pilot['attempts']==1 and pilot['outcome']['gate']=='stop-dense'
note('R17-10 R17-19','INTELLIGENCE.md','D precision 27/30 on R25.3 and 29/31 on R25.2. Compact pilot stopped on the first contradictory answer. No replacement qualified. R25.4 sealed.')
note('R20-03 R20-04 R20-09','pilot.json','One live assignment, valid receipt, invalid evidence. 4 not sent and 19 not admitted. No new performance or competitor runs.')
note('R20-08','INTELLIGENCE.md',f"Verified single debit {pilot['spent']} RUB. Prior holds preserved, cumulative {pilot['aggregate']} within 250. No paid retries.")
note('R21-07','LEADERBOARD.md','R25.5 24/24 and R25.6 22/24. Unchanged +20% rule. Identical builds triggered false alarms in A/A, 88/90 complete. Product slowdown not established.')
note('R22-01 R22-10','installer.json','Rebuilt and compared all three assets to the R25.6 native records. Owner ZIP byte identical to R25.5 and R25.6.')
note('R22-03','VERIFICATION.md','Local regression passed. Waiting for exact HEAD CI and artifact comparison.')
rows['R22-03']['status']='NOT_RUN'
note('R22-07','OWNER.md','22 scenarios prepared and unscored. No R26 decision.')
note('R22-09','LEADERBOARD.md','QUALITY, COMPETITIVE and OWNER_REVIEW all NO_GO. Original failures and unresolved gates retained.')
assert all(Path(r['evidence_path']).is_file() for r in rows.values())
assert [r['id'] for r in old if r['status']!=rows[r['id']]['status']]==['R22-03']
dest=root/'ACCEPTANCE.csv'
if len(sys.argv)>1:
    path=Path(sys.argv[1])
    ci=read(path)
    assert ci['head']==subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    assert ci['artifact']['head']==ci['head'] and ci['artifact']['name']=='plugin-review-build'
    assert ci['draft'] and ci['autoMergeEnabled'] is False and ci['base']=='feat/r25-6-recall-qualification'
    assert len(ci['checks'])==3 and all(c['status']=='success' for c in ci['checks'])
    assert ci['assets']==installer['assets'] and ci['ownerSHA256']==installer['sha256']
    assert load(dest)==list(rows.values())
    rows['R22-03'].update(status='PASS',actual='All three checks passed at '+ci['head']+'. CI assets match ZIP and native runtime.',evidence_path=path.name)
    dest=path.parent/'ACCEPTANCE-after-CI.csv'
    assert [r['status'] for r in rows.values()]==[r['status'] for r in old]
if not dest.exists():
    with dest.open('x',encoding='utf-8-sig',newline='') as f:
        out=csv.DictWriter(f,fieldnames=old[0].keys(),lineterminator='\n')
        out.writeheader()
        out.writerows(rows.values())
assert load(dest)==list(rows.values())
print(dest,Counter(r['status'] for r in rows.values()))
