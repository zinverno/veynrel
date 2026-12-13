from pathlib import Path
import math,statistics,random,json,sys,re
sys.path.insert(0,'scripts/r252')
from metrics import evaluate
root=Path('research/r253')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
def write(p,x):
    with (root/(p+'.json')).open('x') as out:json.dump(x,out,ensure_ascii=False,indent=2)
def paired(a,b,groups):
    keys=sorted(set(groups[i] for i in a))
    assert a.keys()==b.keys()
    rng=random.Random(253)
    blocks=[[a[k]['ndcg']-b[k]['ndcg'] for k in a if groups[k]==g] for g in keys]
    samples=sorted(sum(map(sum,draw))/sum(map(len,draw)) for draw in (rng.choices(blocks,k=len(keys)) for _ in range(20000)))
    return dict(delta=statistics.mean(v for block in blocks for v in block),topics=len(keys),low=samples[249],high=samples[19750])
def search():
    raw=read('search')
    meta={x['id']:x for x in read('panel/ret-gold')}
    gold={k:r['grades'] for k,r in meta.items()}
    checks=read('panel/check-ret')
    assert set(r['id'] for r in checks)==set(gold)
    review={r['id']:sorted(set(r['answers'])^set(gold[r['id']])) for r in checks}
    assert sorted(len(q['grades'])==0 for q in meta.values()).count(True)==8
    groups={k:d['topic'] for k,d in meta.items()}
    per,summary={},{}
    for arm in ['bge','miyo','smart-lookup']:
        queries=raw[arm]['queries']
        for field in (['paths','limited','refine'] if arm=='bge' else ['paths','limited'] if arm=='miyo' else ['paths']):
            name=arm+'-'+field
            rows=[dict(id=q['id'],paths=q['detail']['order'] if field=='refine' else q[field]) for q in queries]
            timing={'paths':'ms','limited':'poolMs','refine':'refineMs'}[field]
            ms=sorted(q[timing] for q in queries)
            m,p=evaluate(rows,gold)
            del m['r30']
            m.update(medianMs=statistics.median(ms),p95Ms=ms[math.ceil(.95*len(ms))-1],p10=statistics.mean(x['r10']*len(gold[k])/10 for k,x in p.items()))
            m['byLanguage']={lang:statistics.mean(v['ndcg'] for k,v in p.items() if meta[k]['lang']==lang) for lang in {meta[k]['lang'] for k in p}}
            per[name]=p
            summary[name]=m
            print(name,*[round(m[x],4) for x in ['ndcg','mrr','p5','p10','r5','r10','empty','medianMs','p95Ms']])
    test={f:paired(per['bge-'+f],per['miyo-'+f],groups) for f in ['paths','limited']}
    print(test,'review differences',sum(bool(v) for v in review.values()))
    return dict(summary=summary,primary=test,disagreements={k:v for k,v in review.items() if v},sensitivity=paired(per['bge-refine'],per['bge-paths'],groups))
def health():
    raw=read('health')
    gold={r['path']:r for r in read('panel/hlt-gold')}
    review=read('panel/check-hlt')
    out=dict(disagreements=[r['path'] for r in review if any(r[k]!=gold[r['path']][k] for k in ('isolated','broken','literalException'))])
    for n in ('candidate','find-unlinked-files'):
        d=raw[n]
        r=out[n]={}
        if 'predictions' in d:
            iso={p for t,p in d['predictions'] if t=='orphan-note'}
            broken={p for t,p in d['predictions'] if t=='broken-link'}
        else:
            iso={p.removesuffix('.md')+'.md' for p in re.findall(r'^- \[\[([^\]]+)\]\]',d['orphaned files output.md'],re.M)}
            broken={p.removesuffix('.md')+'.md' for p in re.findall(r' in \[\[([^\]]+)\]\]',d['broken links output.md'])}
            assert len(iso)==d['orphaned files output.md'].count('- [[')
            assert len(broken)==d['broken links output.md'].count('- [[')
        for task,pred in [('isolated',iso),('broken',broken)]:
            expected={k for k,v in gold.items() if v[task]}
            assert len(expected)==10
            selected=pred & gold.keys()
            tp=len(selected & expected)
            r[task]=dict(tp=tp,fp=len(selected)-tp,fn=10-tp,precision=tp/len(selected) if selected else None,recall=tp/10,f1=2*tp/(10+len(selected)),outsideScope=len(pred-selected),false=sorted(selected-expected))
            print(n,task,tp,len(selected),len(pred-selected))
    return out
if __name__=='__main__':
    a=search();b=health()
    write('scores',dict(search=a,health=b))
