"""Reproduce the owner ZIP, tied to the exact code, desktop receipts and observed run."""
from pathlib import Path
import hashlib,json,subprocess,sys,argparse
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root/'scripts/r24'))
from delivery import verify_candidate,package
base=root/'research/r256'
native=base/'native'
read=lambda f:json.loads(f.read_bytes())
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
def validate():
    perf=read(base/'delivery-performance.json')
    assets=perf['runtime']['candidate']
    assert len(perf['assignments'])==90 and len(perf['gate'])==24
    assert {k:sha(root/k) for k in ('main.js','manifest.json','styles.css')}==assets
    for p,digest in perf['adapters'].items():assert sha(root/p)==digest
    assert read(base/'regression.json')['runtime']==assets
    scenarios=read(native/'media.json')['scenarios']
    assert len(scenarios)==14 and sum(scenarios.values())==301
    for name,n in scenarios.items():
        d=read(native/(name+'.json'))
        assert d['artifacts']==assets and len(d['checks'])==n and not d['exceptions']
        assert d['control']['processGroupClean'] and d['control']['cdpClosed'] and d['control']['exitCode']==0
        if name.startswith(('r24-','r25c-')):
            assert d['passed'] and not d['providerRequests']
            if name=='r24-workshop':assert d['measuredMs']>0 and d['fullLog']==2
            elif name.startswith('r25c-cloud'):assert d['firstTrace'][1:]==['/key','/credits','/chat/completions','/generation']
            else:assert 0<d['initialization']['n']<=19
        if name=='semantic-floating-recall-pair':
            assert not d['externalRequests'] and d['status']=='PASS' and d['fixtureRequests']==1
    assert read(root/'manifest.json')['version']==read(root/'package.json')['version']=='2.5.0'
    return dict(commit=perf['head'],metadata='2.5.0',release=False,archive='Veynrel-2.6.0-R25.6-owner-review.zip',
        sha256=hashlib.sha256(package()).hexdigest(),assets=assets,lock=sha(root/'package-lock.json'))
if __name__=='__main__':
    if not __debug__:raise SystemExit('Validation requires Python assertions')
    parser=argparse.ArgumentParser()
    parser.add_argument('--record',action='store_true')
    parser.add_argument('--write',type=Path)
    parser.add_argument('--check',type=Path)
    args=parser.parse_args()
    facts=validate()
    target=native/'installer.json'
    if args.record:
        tree=subprocess.check_output(['git','rev-parse',facts['commit']+'^{tree}'],cwd=root,text=True).strip()
        with target.open('x') as out:json.dump({**facts,'tree':tree},out,indent=2);out.write('\n')
    assert all(read(target)[k]==v for k,v in facts.items())
    verify_candidate.proof=native
    data=verify_candidate.assemble()
    if args.write:
        with args.write.open('xb') as f:f.write(data)
    if args.check:assert args.check.read_bytes()==data
    print(facts['archive'],facts['sha256'])
