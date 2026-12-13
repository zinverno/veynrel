"""Verify the separate delay probe, retaining its original sampling point."""
from pathlib import Path
import hashlib,json,os
root=Path('research/r256')
base=Path(os.environ['BASE'])
assets={p:hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in ('main.js','manifest.json','styles.css')}
results=[]
for delay in [0,450]:
    lines=(base/'runs'/f'diag-one-{delay}.log').read_text().splitlines()
    control=json.loads(lines[-1])
    assert control['exitCode']==0 and control['processGroupClean'] and control['cdpClosed']
    raw=(Path(lines[0])/Path(control['root']).name/'report.json').read_bytes()
    d=json.loads(raw)
    assert d['artifacts']==assets and d['passed'] and not d['exceptions'] and d['delayMs']==delay
    assert len(d['imports'])==3 and all(x['clicks']==1 and x['confirmed'] and x['onDisk'] for x in d['imports'])
    assert [x['active'] for x in d['imports']]==[2,3,1]
    assert d['converged']['disk'] and d['converged']['editor'] and d['converged']['active']==0
    results.append(dict(raw=hashlib.sha256(raw).hexdigest(),**{k:d[k] for k in ['versions','delayMs','atOriginalCheck','converged','imports','checks','artifacts']}))
with (root/'delays.json').open('x') as out:json.dump(results,out,indent=2)
