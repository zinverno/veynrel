"""Publish allow-listed evidence. Desktop profiles and credentials stay outside the checkout."""
from pathlib import Path
import json,os,hashlib,sys
base=Path(os.environ['BASE'])
root=Path('research/r253')
logs=base/'runs'
def write(name,d):
    with (root/(name+'.json')).open('x') as out:json.dump(d,out,ensure_ascii=False,indent=2)
def src(name):return (logs/(name+'.log')).read_text().splitlines()
def bytesof(paths):return sum(f.stat().st_size for p in paths for f in ([p] if p.is_file() else p.rglob('*')) if f.is_file() and not f.is_symlink())
def control(name,*keys):
    lines=src(name)
    meta=json.loads(lines[-1])
    assert meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed'],name
    folder=Path(lines[0])/'veynrel-control'
    raw=(folder/'observation.json').read_bytes()
    obs=json.loads(raw)
    assert not obs.get('failure')
    d={k:obs[k] for k in ('arm','track','hashes','plugins','readyMs','modified','registered','queries','model','indexed','related','heap','indexMs',*keys) if k in obs}
    d.update(control={k:meta[k] for k in ('exitCode','processGroupClean','cdpClosed','seconds')},rawHash=hashlib.sha256(raw).hexdigest())
    if name=='control-bge':
        files=list((folder/'vault').rglob('vector-*'))
        assert len(files)==2 and len(d['queries'])==48
        d.update(indexBytes=bytesof(files),batches=list(map(json.loads,(folder.parent/'batches.ndjson').read_bytes().splitlines())))
    if name.startswith('control-smart'):d['envBytes']=bytesof([folder/'vault/.smart-env'])
    return d
if __name__=='__main__':
    m=src('control-miyo')
    d=json.loads(m[-1])
    path=Path(m[0])/'home/.config/Miyo'
    d['diskBytes']=bytesof([path/'qdrant_storage',*path.glob('index_manifest.db*')])
    assert len(d['queries'])==48 and d['indexed']==60
    search={'miyo':d}
    for arm in ['bge','smart-lookup','smart-connections','copilot']:
        r=control('control-'+arm)
        assert not r.get('modified')
        search[arm]=r
    write('search',search)
    health={n:control('health-'+n,'input','predictions','broken links output.md','orphaned files output.md') for n in ('candidate','find-unlinked-files','obsidian-linter')}
    assert all(not x['modified'] for x in health.values())
    write('health',health)
