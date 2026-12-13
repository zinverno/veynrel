"""Preserve original failures alongside the final reports on the same production bytes."""
from pathlib import Path
import os,json,hashlib
root=Path('research/r254')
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
assert {k:v for k,v in exits.items() if v}=={'ux':1,'fresh-summary':143}
proof={}
for name,expected in [('full',['249 passed (249)','5974 passed (5974)']),('full-lint',['0 errors, 6 warnings']),('recall-mut',['11/11 Recall mutations killed']),('org-mut',['5/5 organization mutations killed']),('proposals-mut',['5/5 Stage 11 mutations killed']),('lab',['Ran 11 tests','OK']),('isolation',['pass 2','fail 0'])]:
    log=logs/(name+'.log')
    assert exits[name]==0 and all(s in log.read_text() for s in expected)
    proof[name]=dict(verified=expected,sha256=sha(log))
native={}
for name in ['inbox','classify','organization-rules','apply-links','apply-short-links','apply-guards','apply-single']:
    rc,digest,r=report(name)
    assert rc==0 and r['status']=='PASS' and not r['externalRequests'] and not r['exceptions']
    assert r['assets']==assets and all(v['before']==v['after'] for v in r['markdown'].values())
    native[name]=dict(checks=r['checks'],unchanged=len(r['markdown']),fixtureRequests=len(r['providerRequests']),sha256=digest)
for name,file,n in [('fresh2','fresh2',64),('minimal','minimal',65)]:
    rc,digest,d=report('proof25-'+name)
    assert rc==0 and d['passed'] and d['artifacts']==assets and len(d['checks'])==n
    assert digest==json.loads((root/('native/'+file+'.json')).read_bytes())['rawSHA256']
assert exits['ux2']==0 and exits['fresh2']==0
early={}
for name,why in [('ux-driver','Timed out after Undo click, delivery of the click not observed'),
        ('movers-fileorganizer2000','Harness awaited exactly 44 files despite additional plugin files')]:
    log=(logs/(name+'.log')).read_text().splitlines()
    meta=json.loads(log[-1])
    assert meta['exitCode']!=0
    early[name]=dict(exit=meta['exitCode'],cause=why,log=sha(logs/(name+'.log')))
early['proof25-fresh']=dict(exit=143,cause='Process interrupted, no completed receipt',log=sha(logs/'proof25-fresh.log'))
for name in ['links-red','number-red','receipts-red','metric-red','control-bge','compose-bundle-failed']:
    early[name]=dict(log=sha(logs/(name+'.log')))
with (root/'regression.json').open('x') as out:
    json.dump(dict(installerRuntime=assets['main.js'],local=proof,exits=exits,additional=native,early=early),out,indent=2)
