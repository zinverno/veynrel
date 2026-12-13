"""Public proof inputs with no account records, profile paths or local service addresses."""
from pathlib import Path
import os,json,hashlib
root=Path('research/r252')
base=Path(os.environ['BASE'])
runs=base/'runs'
def write(name,d):
    with (root/name).open('x') as out:json.dump(d,out,ensure_ascii=False,indent=2)
def control(name):
    lines=(runs/(name+'.log')).read_text().splitlines()
    meta=json.loads(lines[-1])
    assert meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed'],name
    folder=Path(lines[0])/'veynrel-control'
    obs=json.loads((folder/'observation.json').read_bytes())
    assert not obs.get('failure') and not obs.get('modified')
    keys=['arm','track','hashes','plugins','readyMs','duration','registered','panel','predictions','broken links output.md','orphaned files output.md','options','related','count','modified','model','indexed','index','input','minChars']
    return dict(**{k:obs[k] for k in keys if k in obs},control={k:meta[k] for k in ('exitCode','processGroupClean','cdpClosed','seconds')},
                raw=hashlib.sha256((folder/'observation.json').read_bytes()).hexdigest())
obs={p.stem:control(p.stem) for p in sorted(runs.glob('free-*.log'))}
write('other.json',obs)
from health_metrics import health
write('health.json',{k:health(obs['free-HLT-'+k],root) for k in ['candidate','find-unlinked-files']})
