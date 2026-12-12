"""Diagnostic, 1k first click, never used to replace primary timings."""
import sys,json,hashlib,subprocess,os
from pathlib import Path
arm,=sys.argv[1:]
assert arm in ('before','after')
root=Path(os.environ['BASE'])/'runs'
assets={f:hashlib.sha256(Path(f).read_bytes()).hexdigest() for f in ('main.js','manifest.json','styles.css')}
if arm=='before':assert assets==json.loads(Path('research/r25c/history/R25.1b-CI.json').read_bytes())['assets']
runner=Path('scripts/r24/run-native').read_text().replace('/work/scripts/r24/profile.mjs','/work/scripts/r25c/profile.mjs')
rows=[]
for n in range(5):
    name=f'trace-{arm}-{n}'
    log=root/(name+'.log')
    if not log.exists():subprocess.run(['bash','-s','--',name,'candidate','1000'],input=runner.encode(),check=True)
    lines=log.read_text().splitlines()
    control=json.loads(lines[-1])
    assert control['exitCode']==0 and control['cdpClosed'] and control['processGroupClean']
    obs=(Path(lines[0])/'veynrel-control/observation.json').read_bytes()
    data=json.loads(obs)
    assert data['loaded'] and {k.split('/')[1]:v for k,v in data['hashes'].items()}==assets
    row=dict(openMs=data['perf']['openMs'],sha=hashlib.sha256(obs).hexdigest(),**data['perf']['probe'])
    rows.append(row)
    print(row['openMs'],row['events'],flush=True)
with Path('research/r25c/'+arm+'.json').open('x') as out:json.dump(dict(assets=assets,rows=rows),out,indent=2)
