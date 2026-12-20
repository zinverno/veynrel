"""Reproduce the local R23 ZIP, checking the production assets and every cited native receipt."""
import argparse, hashlib, io, json, subprocess, sys, zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[2]
proof=root/'research/r23/native'
sys.path.insert(0,str(root/'research/benchmark-lab'))
import verify_candidate

def check(ok,message):
    if not ok: raise ValueError(message)

def sha(b):
    return hashlib.sha256(b).hexdigest()

def read(path):
    return json.loads(path.read_bytes())

def package():
    bundle=io.BytesIO()
    with zipfile.ZipFile(bundle,'w') as archive:
        for name in ['main.js','manifest.json','styles.css']:
            entry=zipfile.ZipInfo('ai-knowledge-hub/'+name,(2026,12,12,0,0,0))
            entry.compress_type=zipfile.ZIP_DEFLATED
            entry.external_attr=0o100644<<16
            archive.writestr(entry,(root/name).read_bytes())
    return bundle.getvalue()

def receipt():
    series=read(proof.parent/'delivery-performance.json')
    assets=series['runtime']['candidate']
    check(series['complete'] and len(series['gate'])==24,'incomplete matched observations')
    for scenario in ['fresh2','minimal','upgrade-redesign','upgrade-stable','semantic-floating-radial',
                     'semantic-floating-recall-safety','resume-batch-full','semantic-floating-recall-pair']:
        record=read(proof/(scenario+'.json'))
        check(record['artifacts']==assets,scenario+' asset mismatch')
        if scenario=='semantic-floating-recall-pair':
            c=record['control']
            check(not record['exceptions'] and not record['externalRequests'] and record['status']=='PASS'
                  and record['fixtureRequests']==1 and c['exitCode']==0 and c['processGroupClean'] and c['cdpClosed'],scenario)
    check(read(root/'manifest.json')['version']==read(root/'package.json')['version']=='2.5.0','version drift')
    return dict(commit=series['head'],metadata='2.5.0',release=False,archive='Veynrel-2.6.0-R23-owner-review.zip',
                sha256=sha(package()),assets=assets,lock=sha((root/'package-lock.json').read_bytes()))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--record',action='store_true')
    parser.add_argument('--write',type=Path)
    parser.add_argument('--check',type=Path)
    args=parser.parse_args()
    facts=receipt()
    target=proof/'installer.json'
    if args.record:
        tree=subprocess.check_output(['git','rev-parse',facts['commit']+'^{tree}'],cwd=root,text=True).strip()
        with target.open('x') as out: json.dump({**facts,'tree':tree},out,indent=2);out.write('\n')
    saved=read(target)
    check(all(saved[k]==v for k,v in facts.items()),'receipt drift')
    # Reuse the earlier checks for native upgrade, rollback, batch restart and zero implicit calls.
    verify_candidate.proof=proof
    data=verify_candidate.assemble()
    if args.write:
        with args.write.open('xb') as out:out.write(data)
    if args.check:check(args.check.read_bytes()==data,'zip mismatch')
    print(facts['archive'],sha(data))

if __name__=='__main__': main()
