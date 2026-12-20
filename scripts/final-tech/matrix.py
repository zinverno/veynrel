"""Preserve original criteria. Only a matching receipt can change the two pending build gates."""
from collections import Counter
import csv, json, subprocess, sys
from pathlib import Path
assert __debug__
root = Path('research/final-tech')
def load(p):
    with p.open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))
def read(p):return json.loads(p.read_bytes())
def definitions(items):return [list(r.values())[:5] for r in items]
old=load(root.parent/'r258/ACCEPTANCE.csv')
assert definitions(old)==definitions(load(root.parent/'benchmark-lab/ACCEPTANCE.csv'))
rows={r['id']:dict(r) for r in old}
assert len(rows)==len(old)==98
assert Counter(r['status'] for r in old)==dict(PASS=78,FAIL=3,BLOCKED=14,NOT_RUN=3)
def note(keys,file,actual,status=None):
    for k in keys.split():
        rows[k].update(actual=actual,evidence_path=str(root/file))
        if status:rows[k]['status']=status
p=read(root/'performance.json')
n=read(root/'native.json')
s=read(root/'security.json')
a=read(root/'installer.json')
f=read(root/'finance.json')
assert p['complete']==p['ready']==90 and p['status']=='PASS' and p['passed']==24
assert len(p['criteria'])==24 and all(x['ratio']<=1.2 and x['passRatio'] for x in p['criteria'])
assert len(n['core'])==14 and sum(len(r['checks']) for r in n['core'].values())==301
assert all(r['assets']==a['assets']==s['assets'] for r in n['core'].values())
assert len(n['focused']['keys-final']['checks'])==22 and n['focused']['keys-final']['assets']==a['assets']
assert s['production']['vulnerabilities']['total']==0 and len(s['negativeScans'])==4
assert not f['requestCount'] and not f['eligible']
note('R17-10 R17-19','REPORT.md','Original validator shipped. D precision 27/30 and 29/31. Offline improvement lacks blind qualification. Financial gate stopped before reading the panel.')
note('R17-08 R17-21','native.json','Batch and payment restart exercised on isolated desktop. Simulated uncertain receipt retained. No unsolicited send or retry.')
note('R17-05 R17-06 R17-07','native.json','Editor generation, cancel, stale protection, native Undo/Redo and rescan verified on installed bytes. Delay and overlapping reads included.')
note('R19-10 R19-13','native.json','CSV, vocabulary and supported Anki text. Concurrent apply, disk acknowledgement, duplicate protection, late edit and guarded Undo.')
note('R19-14','native.json','Real desktop DOM and CDP keys. Forward and reverse Tab, reveal, rating, editable targets, focus return, dialogs, narrow dark, light and reduced motion. No hardware or assistive technology claim.','PASS')
note('R20-01 R20-06','freeze.json','Frozen single offline candidate and exact input digests. 360 paired verdicts, Wilson intervals and topic sensitivity. No independent score.')
note('R20-03 R20-04 R20-09','scores.json','All disclosed archival results including invalid and missed. Masked neighbours without labels stay unknown. Zero live assignments.')
note('R20-08','finance.json','Decimal preflight exceeds both caps. No new spend or holds. Previous exposure '+f['exposure']+' RUB including preserved holds.')
note('R20-10','REPORT.md','Offline replay of original runtime and archived trial commit. Offline reproduction of all 24 ratios from raw data.')
note('R20-11','SECURITY.md','Public evidence restricted to synthetic inputs, decisions, fingerprints and redacted aggregates. Runtime and repository changes scanned.')
note('R21-07','performance.json','One fixed rotation, 90/90, 24/24 at original 1.20 ceiling. Max +8.44%. Wide cold-start intervals. Previous failures preserved.','PASS')
note('R21-09','native.json','No open P0 in the exercised product. Protected inputs, MOC, consent, restart and retry checks. Matched safety comparison remains incomplete.')
note('R22-01 R22-10','installer.json','Test archive 2.5.0. All three native assets pinned. No tag or release.')
note('R22-02','native.json','Verified separate 2.5.0 and #172 upgrades, 10/50/100k restarts, inverse event and full restore.')
note('R22-03','REPORT.md','Local tests and mutations passed. Exact head CI and downloaded artifact pending.')
note('R22-04','SECURITY.md','License and origin checks, no scan hits in the runtime. Seven moderate dev rows, three advisories. Awaiting CI artifact identity.')
note('R22-05','security.json','Only reviewed production inputs in bundle, no lab code. Consent and network isolation exercised in native.json.')
note('R22-07','REPORT.md','U01 through U22 unscored. Owner has not authorized R26.')
note('R22-09','REPORT.md','QUALITY, COMPETITIVE and OWNER_REVIEW all NO_GO. Preserved failures and unresolved gates.')
assert all(Path(r['evidence_path']).is_file() for r in rows.values())
dest=root/'ACCEPTANCE.csv'
changed={'R19-14','R21-07'}
if len(sys.argv)>1:
    path=Path(sys.argv[1])
    ci=read(path)
    assert ci['head']==subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    assert ci['artifact']['head']==ci['head'] and ci['artifact']['name']=='plugin-review-build'
    assert ci['draft'] and ci['autoMergeEnabled'] is False and ci['base']=='research/r25-8-final-qualification'
    assert len(ci['checks'])==3 and all(c['status']=='success' for c in ci['checks'])
    assert ci['assets']==a['assets'] and ci['ownerSHA256']==a['sha256'] and ci['sizes']==a['sizes']
    assert ci['productionInputs']==s['checkedInputs'] and ci['byteEqual'] is True
    assert load(dest)==list(rows.values())
    rows['R22-03'].update(status='PASS',actual='Three checks passed at '+ci['head']+'. CI assets match ZIP and native files.',evidence_path=path.name)
    rows['R22-04'].update(status='PASS',actual='CI bytes identical to scanned files. No runtime findings. Provenance, licenses and limitations disclosed. Seven moderate dev rows, three advisories remain.')
    dest=path.parent/'ACCEPTANCE-after-CI.csv'
    changed.update(['R22-03','R22-04'])
assert {r['id'] for r in old if r['status']!=rows[r['id']]['status']}==changed
if not dest.exists():
    with dest.open('x',encoding='utf-8-sig',newline='') as f:
        out=csv.DictWriter(f,fieldnames=old[0].keys(),lineterminator='\n')
        out.writeheader()
        out.writerows(rows.values())
assert load(dest)==list(rows.values())
print(dest,Counter(r['status'] for r in rows.values()))
