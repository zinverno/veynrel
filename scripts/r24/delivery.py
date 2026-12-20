"""Reproduce the local R24 ZIP, checking the production assets and every cited native receipt."""
import argparse, hashlib, io, json, subprocess, sys, zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[2]
proof=root/'research/r24/native'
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
    fit=read(proof.parent/'fsrs-history.json')
    for name,h in fit['implementation'].items():
        check(sha((root/'recall/scheduler'/(name+'.ts')).read_bytes())==h,'FSRS drift '+name)
    check(sha((root/'scripts/r24/fsrs-history.mjs').read_bytes())==fit['runner'] and
          sha((proof.parent/'FSRS_PROTOCOL.md').read_bytes())==fit['protocol'],'optimizer protocol drift')
    pairs=read(proof.parent/'independent.json')
    check(pairs['fingerprint']==read(proof.parent/'pairs-freeze.json')['fingerprint'] and
          pairs['receiptSHA256']==read(proof.parent/'pairs-seal.json')['receiptSHA256'],'pair receipt drift')
    for file,h in series['adapters'].items():
        check(sha((root/file).read_bytes())==h,'benchmark adapter drift '+file)
    for file,h in read(proof.parent/'history-production.json')['inputs'].items():
        check(sha((root/file).read_bytes())==h,'history input drift '+file)
    check(len(series['assignments'])==45 and sum(x['status']=='complete' for x in series['attempts'])==45,
          'matched cohort requires 45 completed sessions')
    for scenario in ['r24-workshop','r24-10000','r24-50000','r24-100000','fresh2','minimal','upgrade-redesign','upgrade-stable','semantic-floating-radial',
                     'semantic-floating-recall-safety','resume-batch-full','semantic-floating-recall-pair']:
        record=read(proof/(scenario+'.json'))
        check(record['artifacts']==assets,scenario+' asset mismatch')
        if scenario.startswith('r24-'):
            c=record['control']
            check(record['passed'] and not record['exceptions'] and not record['providerRequests']
                  and c['exitCode']==0 and c['processGroupClean'] and c['cdpClosed'],scenario)
            if scenario=='r24-workshop':
                check(len(record['checks'])==27 and len(record['screenshots'])==13 and record['measuredMs']>0
                    and record['fullLog']==2,'incomplete user journey')
            else:
                check(0<record['initialization']['n']<=19 and len(record['checks'])==4,'unbounded open')
        if scenario=='semantic-floating-recall-pair':
            c=record['control']
            check(not record['exceptions'] and not record['externalRequests'] and record['status']=='PASS'
                  and record['fixtureRequests']==1 and c['exitCode']==0 and c['processGroupClean'] and c['cdpClosed'],scenario)
    check(read(root/'manifest.json')['version']==read(root/'package.json')['version']=='2.5.0','version drift')
    return dict(commit=series['head'],metadata='2.5.0',release=False,archive='Veynrel-2.6.0-R24-owner-review.zip',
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
