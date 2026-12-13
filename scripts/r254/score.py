"""Frozen paired topic analysis. No filtering by score, language or response."""
from pathlib import Path
import math,statistics,random,json,sys
sys.path.insert(0,'scripts/r252')
from metrics import evaluate
root=Path('research/r254')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
def paired(a,b,groups):
    keys=sorted(set(groups[i] for i in a))
    assert a.keys()==b.keys() and len(keys)==64
    rng=random.Random(254)
    blocks=[[a[k]['ndcg']-b[k]['ndcg'] for k in a if groups[k]==g] for g in keys]
    assert all(len(block)==2 for block in blocks)
    samples=sorted(sum(map(sum,draw))/sum(map(len,draw)) for draw in (rng.choices(blocks,k=len(keys)) for _ in range(20000)))
    return dict(delta=statistics.mean(v for block in blocks for v in block),topics=len(keys),low=samples[249],high=samples[19750])
def search():
    raw=read('search')
    meta={x['id']:x for x in read('panel/ret-gold')}
    gold={k:r['grades'] for k,r in meta.items()}
    docs={d['path'] for d in read('panel/ret-docs')}
    pools={r['id']:{v+'.md' for v in r['pool']} for r in map(json.loads,(root/'panel/ret-common.jsonl').read_text().splitlines())}
    assert len(docs)==192 and set(pools)==set(meta) and len(meta)==144 and sum(not v for v in gold.values())==16
    for k,g in gold.items():
        assert len(pools[k])==12 and set(g)<=pools[k]<=docs and all(0<v<=3 for v in g.values())
    groups={k:d['topic'] for k,d in meta.items()}
    per,summary={},{}
    for arm in ['bge','miyo']:
        queries=raw[arm]['queries']
        for field in ['paths','limited']:
            name=arm+'-'+field
            rows=[dict(id=q['id'],paths=q[field]) for q in queries]
            assert all(set(r['paths'])<=(docs if field=='paths' else pools[r['id']]) for r in rows)
            ms=sorted(q['ms' if field=='paths' else 'poolMs'] for q in queries)
            m,p=evaluate(rows,gold)
            del m['r30']
            m.update(medianMs=statistics.median(ms),p95Ms=ms[math.ceil(.95*len(ms))-1],p10=statistics.mean(x['r10']*len(gold[k])/10 for k,x in p.items()))
            m['byLanguage']={lang:statistics.mean(v['ndcg'] for k,v in p.items() if meta[k]['lang']==lang) for lang in sorted({meta[k]['lang'] for k in p})}
            m['negativeHits']=[dict(id=r['id'],count=len(r['paths'])) for r in rows if not gold[r['id']]]
            per[name]=p
            summary[name]=m
            print(name,*[round(m[x],4) for x in ['ndcg','mrr','p5','p10','r5','r10','empty','medianMs','p95Ms']])
    test={f:paired(per['bge-'+f],per['miyo-'+f],groups) for f in ['paths','limited']}
    print(test)
    return dict(summary=summary,primary=test,passed=all(k['low']>=-.02 for k in test.values()))
if __name__=='__main__':
    data=search()
    with (root/'scores.json').open('x') as out:json.dump(data,out,indent=2)
