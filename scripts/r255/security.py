"""Offline cross-check of the npm reports against the exact lock and installer inputs."""
import os,hashlib,json
from pathlib import Path
base=Path(os.environ['BASE'])
root=Path('research/r255')
def read(p):return json.loads(Path(p).read_bytes())
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
prod=read(base/'runs/audit-prod.json')
dev=read(base/'runs/deps.json')
assert not prod['vulnerabilities']
totals=dev['metadata']['vulnerabilities']
assert totals['total']==totals['moderate']==7
inputs=read('.esbuild/meta.json')['outputs']['main.js']['inputs']
assert not any('/minimatch/' in k or '/moment/' in k for k in inputs)
lock=read('package-lock.json')['packages']
evidence={}
for k,v in dev['vulnerabilities'].items():
    assert not v['fixAvailable'] or v['fixAvailable']['isSemVerMajor']
    versions={p:lock[p]['version'] for p in v['nodes']}
    assert all(lock[p]['dev'] for p in versions)
    evidence[k]=dict(instances=versions,advisories=[s['url'] for s in v['via'] if isinstance(s,dict)],upstream=[s for s in v['via'] if isinstance(s,str)],fix=v['fixAvailable'])
with (root/'security.json').open('x') as out:json.dump(dict(lock=sha('package-lock.json'),runtime=prod['metadata']['vulnerabilities'],dev=totals,inputs=len(inputs),findings=evidence),out,indent=2)
