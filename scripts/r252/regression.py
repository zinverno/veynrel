"""Summarize the owner build, including the first failed desktop assertion."""
from pathlib import Path
import os,json,hashlib
root=Path('research/r252')
logs=Path(os.environ['BASE'])/'runs'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
assets={p:sha(p) for p in ['main.js','manifest.json','styles.css']}
assert {p:h for h,p in (s.split() for s in (logs/'production.hash').read_text().splitlines())}==assets
def report(name):
    lines=(logs/(name+'.log')).read_text().splitlines()
    control=json.loads(lines[-1])
    path=Path(lines[0])/Path(control['root']).name/'report.json'
    assert control['processGroupClean'] and control['cdpClosed']
    return control['exitCode'],sha(path),json.loads(path.read_bytes())
exits={r[1]:int(r[3]) for line in (logs/'verification.log').read_text().splitlines() if (r:=line.split())[2]=='exit'}
assert len(exits)==26 and {k:v for k,v in exits.items() if v}=={'fresh-summary':1}
proof={}
for name,expected in [('full',['248 passed (248)','5957 passed (5957)']),('full-lint',['0 errors, 6 warnings']),('recall-mut',['11/11 Recall mutations killed']),('org-mut',['5/5 organization mutations killed']),('proposals-mut',['5/5 Stage 11 mutations killed']),('lab',['Ran 11 tests','OK']),('isolation',['pass 2','fail 0'])]:
    log=logs/(name+'.log')
    assert exits[name]==0 and all(s in log.read_text() for s in expected)
    proof[name]=dict(verified=expected,sha256=sha(log))
native={}
for name in ['inbox','classify','organization-rules']:
    rc,digest,r=report(name)
    assert rc==0 and r['status']=='PASS' and not r['externalRequests'] and not r['exceptions']
    assert r['assets']==assets and all(v['before']==v['after'] for v in r['markdown'].values())
    native[name]=dict(checks=r['checks'],unchanged=len(r['markdown']),fixtureRequests=len(r['providerRequests']),sha256=digest)
rc,digest,d=report('proof25-fresh')
snap=d['failureState']['snapshot']
assert rc!=0 and not d['passed'] and d['artifacts']==assets and 'Retry-load and Refresh' in d['error']
first=dict(exit=rc,sha256=digest,successful=len(d['checks']),error=d['error'],**{k:snap.get(k) for k in ['loadState','inventoryEstablished','inventoryResult','ingesting','refreshing']})
rc,digest,d=report('proof25-fresh-ready')
assert rc==0 and d['passed'] and d['artifacts']==assets and len(d['checks'])==64
assert digest==json.loads((root/'native/fresh2.json').read_bytes())['rawSHA256']
with (root/'regression.json').open('x') as out:
    json.dump(dict(installerRuntime=assets['main.js'],local=proof,exits=exits,additional=native,
        firstFresh=first,readyFresh=dict(exit=rc,sha256=digest,harness=sha('scripts/r252/fresh'))),out,indent=2)
lines=(logs/'moc.log').read_text().splitlines()
control=json.loads(lines[-1])
path=Path(lines[0])/'veynrel-control'/'observation.json'
d=json.loads(path.read_bytes())
assert control['exitCode']==0 and control['processGroupClean'] and control['cdpClosed']
assert d['loaded'] and not d.get('failure') and len(d['checks'])==5
assert d['hashes']=={'candidate/'+p:h for p,h in assets.items()}
with (root/'moc.json').open('x') as out:
    json.dump(dict(assets=assets,sha256=sha(path),checks=d['checks'],network=d['network'],
        fixture={p:sha(base/p) for base in [Path(os.environ['BASE'])/'assets/UX/vault'] for p in ['Pine.md','Other.md']},
        control={k:control[k] for k in ['exitCode','processGroupClean','cdpClosed','seconds']}),out,indent=2)
