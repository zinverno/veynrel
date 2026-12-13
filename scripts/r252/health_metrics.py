import json
import re
def lines(p):return {d['id']:d for d in map(json.loads,p.read_bytes().splitlines())}
def health(d,root):
    gold=lines(root/'HLT.jsonl')
    cases=lines(root/'cases.jsonl')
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
