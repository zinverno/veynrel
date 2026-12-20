"""Reproduce the three-asset installer from the exact tested build. No publication."""
import argparse,hashlib,sys,json,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'scripts/r24'))
from delivery import package, verify_candidate
lab=root/'research/r254'
proof=lab/'native'
read=lambda f:json.loads(f.read_bytes())
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()

def validate():
    perf=read(lab/'delivery-performance.json')
    assets=perf['runtime']['candidate']
    assert perf['complete'] and len(perf['assignments'])==45 and len(perf['gate'])==24
    assert sum(r['status']=='complete' for r in perf['attempts'])==45
    for f,h in perf['adapters'].items():assert sha(root/f)==h
    prev=root/'research/r24'
    for f,h in read(prev/'history-production.json')['inputs'].items():assert sha(root/f)==h
    fit=read(prev/'fsrs-history.json')
    for f,h in fit['implementation'].items():assert sha(root/'recall/scheduler'/(f+'.ts'))==h
    assert sha(root/'scripts/r24/fsrs-history.mjs')==fit['runner'] and sha(prev/'FSRS_PROTOCOL.md')==fit['protocol']
    frozen=(lab/'freeze.txt').read_text().splitlines()
    assert all(v+'  '+k in frozen for k,v in assets.items())
    operations=read(lab/'operations.json')
    desktop=operations['desktop']
    for row in [*desktop.values(),operations['fault'],operations['twin'],*[operations[k+'-candidate'] for k in ('linked','mixed','transfer')]]:
        assert row['control']['exitCode']==0 and row['control']['processGroupClean'] and row['control']['cdpClosed']
        assert row['hashes']=={'candidate/'+p:h for p,h in assets.items()}
    assert desktop['ux']['unchanged'] and desktop['ux']['actionsToGrade']==3 and desktop['ux']['undoClicks']==1
    assert len(desktop['moc']['checks'])==5
    assert operations['fault']['restored'] and operations['fault']['fullPreview'] and operations['fault']['pathsChecked']
    ledger=read(lab/'ledger.json')
    assert ledger['verified']==sum(x['n'] for x in ledger['phases'].values()) and ledger['unresolvedNew']==0
    assert len(read(lab/'schema-outputs.json')['out'])==120
    search=read(lab/'search.json')['bge']
    assert len(search['queries'])==144 and read(lab/'scores.json')['passed']
    assert search['hashes']['candidate/main.js']==(lab/'discover-runtime.sha256').read_text().split()[0]
    assert read(lab/'security.json')['inputs']==len(read(root/'.esbuild/meta.json')['outputs']['main.js']['inputs'])
    assert read(lab/'security.json')['lock']==sha(root/'package-lock.json')
    assert read(lab/'regression.json')['installerRuntime']==assets['main.js']
    media=read(proof/'media.json')
    assert len(media['scenarios'])==14 and sum(media['scenarios'].values())==301
    for scenario,count in media['scenarios'].items():
        r=read(proof/(scenario+'.json'))
        assert r['artifacts']==assets and len(r['checks'])==count and not r['exceptions']
        assert r['control']['exitCode']==0 and r['control']['processGroupClean'] and r['control']['cdpClosed']
        if scenario.startswith(('r24-','r25c-')):
            assert r['passed'] and not r['providerRequests']
            if scenario=='r24-workshop':assert r['measuredMs']>0 and r['fullLog']==2
            elif scenario.startswith('r25c-cloud'):assert r['firstTrace'][1:]==['/key','/credits','/chat/completions','/generation']
            else:assert 0<r['initialization']['n']<=19
        if scenario=='semantic-floating-recall-pair':
            assert not r['externalRequests'] and r['status']=='PASS' and r['fixtureRequests']==1
    assert read(root/'manifest.json')['version']==read(root/'package.json')['version']=='2.5.0'
    return dict(commit=perf['head'],metadata='2.5.0',release=False,archive='Veynrel-2.6.0-R25.4-owner-review.zip',
        sha256=hashlib.sha256(package()).hexdigest(),assets=assets,lock=sha(root/'package-lock.json'))

if __name__=='__main__':
    if not __debug__:raise SystemExit('Validation requires Python assertions')
    parser=argparse.ArgumentParser()
    parser.add_argument('--record',action='store_true')
    parser.add_argument('--write',type=Path)
    parser.add_argument('--check',type=Path)
    args=parser.parse_args()
    facts=validate()
    target=proof/'installer.json'
    if args.record:
        tree=subprocess.check_output(['git','rev-parse',facts['commit']+'^{tree}'],cwd=root,text=True).strip()
        with target.open('x') as out:json.dump({**facts,'tree':tree},out,indent=2);out.write('\n')
    assert all(read(target)[k]==v for k,v in facts.items())
    verify_candidate.proof=proof
    data=verify_candidate.assemble()
    if args.write:
        with args.write.open('xb') as f:f.write(data)
    if args.check:assert args.check.read_bytes()==data
    print(facts['archive'],facts['sha256'])
