"""Preserve original failures alongside the final reports on the same production bytes."""
from pathlib import Path
import os,json,hashlib
root=Path('research/r255')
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
assert {k:v for k,v in exits.items() if v}=={'full':1,'full-lint':1,'moc':1}
proof={}
for name,expected in [('full2',['250 passed (250)','5978 passed (5978)']),('lint2',['0 errors, 6 warnings']),('recall-mut',['11/11 Recall mutations killed']),('org-mut',['5/5 organization mutations killed']),('proposals-mut',['5/5 Stage 11 mutations killed']),('lab',['Ran 11 tests','OK']),('isolation',['pass 2','fail 0'])]:
    log=logs/(name+'.log')
    assert exits[name]==0 and all(s in log.read_text() for s in expected)
    proof[name]=dict(verified=expected,sha256=sha(log))
native={}
for name in ['inbox','classify','organization-rules','apply-links','apply-short-links','apply-guards','apply-single']:
    rc,digest,r=report(name)
    assert rc==0 and r['status']=='PASS' and not r['externalRequests'] and not r['exceptions']
    assert r['assets']==assets and all(v['before']==v['after'] for v in r['markdown'].values())
    native[name]=dict(checks=r['checks'],unchanged=len(r['markdown']),fixtureRequests=len(r['providerRequests']),sha256=digest)
for name,file,n in [('fresh','fresh2',64),('minimal','minimal',65)]:
    rc,digest,d=report('proof25-'+name)
    assert rc==0 and d['passed'] and d['artifacts']==assets and len(d['checks'])==n
    assert digest==json.loads((root/('native/'+file+'.json')).read_bytes())['rawSHA256']
assert exits['ux']==0 and exits['fresh-summary']==0
assert '1 failed' in (logs/'guard-red.log').read_text() and '121 passed' in (logs/'guard-green.log').read_text()
early={'guard-red':dict(cause='Incompatible positive allowed on overlapping alternatives',log=sha(logs/'guard-red.log'))}
first=(logs/'full.log').read_text()
assert 'Test timed out in 5000ms' in first and 'rolls back triggerMode' in first and '5977 passed' in first
early['full']=dict(exit=1,cause='triggerMode rollback timed out at 5000 ms',log=sha(logs/'full.log'))
assert 'no-unsafe-argument' in (logs/'full-lint.log').read_text()
early['full-lint']=dict(exit=1,cause='Untyped JSON.parse of internally produced card pair',log=sha(logs/'full-lint.log'))
early['moc']=dict(exit=1,cause='Openbox could not start before Obsidian, no application session',log=sha(logs/'moc-driver.log'))
assert exits['moc2']==0
assert '1 passed (1)' in (logs/'trigger.log').read_text()
for check in ['typecheck','build','guard-green','trigger']:
    proof[check]=dict(sha256=sha(logs/(check+'.log')))
with (root/'regression.json').open('x') as out:
    json.dump(dict(installerRuntime=assets['main.js'],local=proof,exits=exits,additional=native,early=early),out,indent=2)
