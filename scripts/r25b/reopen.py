"""Diagnose warm opening separately. Frozen trial order, no gate substitution."""
from pathlib import Path
import hashlib,os,json,subprocess,zipfile,statistics
root=Path(os.environ['BASE'])
work=root/'runs/reopen'
work.mkdir()
old=Path(os.environ['PREV'])/'delivery/Veynrel-2.6.0-R25.1-owner-review.zip'
sha=lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
prior=root/'assets/previous'
assert sha(old)=='682823bd5ba8bd1e5fb585afe8498bf7d5f475e11dc03590d3fb426393a4b2fb'
prior.mkdir()
with zipfile.ZipFile(old) as z:
    for name in ['main.js','manifest.json','styles.css']:
        (prior/name).write_bytes(z.read('ai-knowledge-hub/'+name))
base=Path('scripts/r24/run-native').read_text()
assert base.count('/work/scripts/r24/profile.mjs')==1
base=base.replace('/work/scripts/r24/profile.mjs','/work/scripts/r25b/reopen.mjs')
index=base.index("with Path('/tmp/r24-profile.mjs')")
sources={a:{f:sha(folder/f) for f in ['main.js','manifest.json','styles.css']} for a,folder in
         [('candidate',Path.cwd()),('previous',prior),('redesign',root/'assets/redesign')]}
assert sources['previous']==json.loads(Path('research/r25b/history/R25.1-CI.json').read_bytes())['assets']
order=['redesign','previous','candidate','candidate','previous','redesign']
out={'assets':sources,'order':order,'count':1000,'runs':[]}
for n,arm in enumerate(order):
    launch=base
    if arm=='previous':
        inst="""replace("name==='candidate'?'/work'", "name==='candidate'?'/assets/previous'")"""
        launch=base[:index]+inst+'\n'+base[index:]
    name=f'reopen-{n}-{arm}'
    rc=subprocess.run(['bash','-s','--',name,'redesign' if arm=='redesign' else 'candidate','1000'],input=launch.encode()).returncode
    logs=(root/'runs'/(name+'.log')).read_text().splitlines()
    control=json.loads(logs[-1])
    folder=Path(logs[0])/'veynrel-control'
    assert rc==control['exitCode']==0 and control['cdpClosed'] and control['processGroupClean'],name
    obs=folder/'observation.json'
    data=json.loads(obs.read_bytes())
    assert data['loaded'] and {k.split('/')[1]:v for k,v in data['hashes'].items()}==sources[arm]
    probe=data['perf']['probe']
    assert len(probe['times'])==12 and probe['instrumented']>0
    record=dict(arm=arm,firstOpen=data['perf']['openMs'],readyMs=data['readyMs'],sha=sha(obs),**probe)
    out['runs'].append(record)
    (work/(name+'.json')).write_text(json.dumps(record))
    print(name,record['firstOpen'],statistics.median(v['open'] for v in probe['times']),probe['calls'],flush=True)
with Path('research/r25b/reopen.json').open('x') as f:json.dump(out,f,indent=2);f.write('\n')
