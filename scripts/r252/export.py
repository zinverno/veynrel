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
campaign=base/'secure/campaign'
import re
def lines(p):return {d['id']:d for d in map(json.loads,p.read_bytes().splitlines())}
def health(d):
    gold=lines(campaign/'review/HLT.jsonl')
    cases=lines(base/'assets/HLT/cases.jsonl')
    assert set(cases)==set(gold) and len(cases)==32
    targets={cases[k]['path']:v for k,v in gold.items()}
    if 'predictions' in d:
        iso={p for t,p in d['predictions'] if t=='orphan-note'}
        broken={p for t,p in d['predictions'] if t=='broken-link'}
    else:
        iso=set(re.findall(r'^- \[\[([^\]]+)\]\]',d['orphaned files output.md'],re.M))
        broken={p.removesuffix('.md')+'.md' for p in re.findall(r' in \[\[([^\]]+)\]\]',d['broken links output.md'])}
        assert len(iso)==d['orphaned files output.md'].count('- [[')
        assert len(broken)==d['broken links output.md'].count('- [[')
    result={'literalHits':sum(targets[k]['literalException'] for k in (iso|broken)&targets.keys()),
            'validHits':sum(not any(targets[k][t] for t in ('broken','isolated','literalException')) for k in (iso|broken)&targets.keys())}
    for task,pred in [('isolated',iso),('broken',broken)]:
        expected={k for k,v in targets.items() if v[task]}
        assert len(expected)==8
        selected=pred & targets.keys()
        tp=len(selected & expected)
        result[task]=dict(tp=tp,fp=len(selected)-tp,fn=8-tp,precision=tp/len(selected) if selected else None,
                          recall=tp/8,f1=2*tp/(8+len(selected)),outsideScope=len(pred-selected))
    return result
write('health.json',{k:health(obs['free-HLT-'+k]) for k in ['candidate','find-unlinked-files']})
