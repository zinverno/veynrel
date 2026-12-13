"""Preserve original failures alongside the final reports on the same production bytes."""
from pathlib import Path
import os,json,hashlib
root=Path('research/r255')
logs=Path(os.environ['BASE'])/'runs'
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
assets={p:sha(p) for p in ['main.js','manifest.json','styles.css']}
assert {p:h for h,p in (s.split() for s in (logs/'production.hash').read_text().splitlines())}==assets
def report(name):
    name={'proof25-fresh':'fresh2','organization-rules':'rules3'}.get(name,name)
    lines=(logs/(name+'.log')).read_text().splitlines()
    control=json.loads(lines[-1])
    path=Path(lines[0])/Path(control['root']).name/'report.json'
    assert control['processGroupClean'] and control['cdpClosed']
    return control['exitCode'],sha(path),json.loads(path.read_bytes())
exits={r[1]:int(r[3]) for line in (logs/'verification.log').read_text().splitlines() if (r:=line.split())[2]=='exit'}
recovery={
 'moc':('moc-driver','moc2','display'),
 'history-100000':('history-100000','history2','display'),
 'batch-summary':('batch-final','batch2','display'),
 'feature-video':('feature-video','video2','word note present, unconfirmed apply, no Undo action'),
 'fresh-summary':('proof25-fresh','fresh2','Ctrl+Z postcondition failed, original manual text on disk'),
 'organization-rules':('organization-rules','rules3','confirm control not ready'),
 'rules2':('rules2','rules3','review invalidated before confirmation under load'),
}
assert {k:v for k,v in exits.items() if v}==dict.fromkeys(['full','full-lint',*recovery],1)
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
    if name=='organization-rules':native[name]['startupEvents']=r['registryStartup']
for name,file,n in [('fresh','fresh2',64),('minimal','minimal',65)]:
    rc,digest,d=report('proof25-'+name)
    assert rc==0 and d['passed'] and d['artifacts']==assets and len(d['checks'])==n
    assert digest==json.loads((root/('native/'+file+'.json')).read_bytes())['rawSHA256']
assert exits['ux']==0 and exits['fresh2']==0
assert '1 failed' in (logs/'guard-red.log').read_text() and '121 passed' in (logs/'guard-green.log').read_text()
early={'guard-red':dict(cause='Incompatible positive allowed on overlapping alternatives',log=sha(logs/'guard-red.log'))}
first=(logs/'full.log').read_text()
assert 'Test timed out in 5000ms' in first and 'rolls back triggerMode' in first and '5977 passed' in first
early['full']=dict(exit=1,cause='triggerMode rollback timed out at 5000 ms',log=sha(logs/'full.log'))
assert 'no-unsafe-argument' in (logs/'full-lint.log').read_text()
early['full-lint']=dict(exit=1,cause='Untyped JSON.parse of internally produced card pair',log=sha(logs/'full-lint.log'))
for label,(first,rerun,reason) in recovery.items():
    log=logs/(first+'.log')
    lines=log.read_text().splitlines()
    control=json.loads(lines[-1])
    folder=Path(lines[0])/Path(control['root']).name
    started=(folder/'native-sessions.jsonl').exists()
    assert started==(reason!='display') and control['exitCode']==1 and exits[rerun]==0
    if not started:assert 'Failed to open the display' in (folder/'isolation/openbox.log').read_text()
    early[label]=dict(exit=1,cause=reason,started=started,nextProfile=rerun,log=sha(log),harness=sha(folder/'isolation/harness.log'))
for check in ['typecheck','build','guard-green','trigger']:
    proof[check]=dict(sha256=sha(logs/(check+'.log')))
with (root/'regression.json').open('x') as out:
    json.dump(dict(installerRuntime=assets['main.js'],local=proof,exits=exits,additional=native,early=early),out,indent=2)
