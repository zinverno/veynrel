"""Public offline scoring. Query IDs and rejected assignments always remain in the denominator."""
from pathlib import Path
import math,statistics,os,json,random
def evaluate(rows,gold):
    assert set(r['id'] for r in rows)==set(gold) and len(rows)==len(gold)
    pos,neg={},{}
    for r in rows:
        k=r['id']
        truth=gold[k]
        paths=r['paths']
        assert len(paths)==len(set(paths))
        if not truth:
            neg[k]=not paths
            continue
        def gain(a):return sum((2**x-1)/math.log2(i+2) for i,x in enumerate(a[:10]))
        g=gain([truth.get(p,0) for p in paths])/gain(sorted(truth.values(),reverse=True))
        hits=[i+1 for i,p in enumerate(paths) if p in truth]
        pos[k]=dict(ndcg=g,mrr=1/hits[0] if hits and hits[0]<=10 else 0,p5=sum(i<=5 for i in hits)/5,
                    **{'r'+str(n):sum(i<=n for i in hits)/len(truth) for n in (5,10,30)})
    return dict(n=len(pos),negatives=len(neg),empty=sum(neg.values()),**{k:statistics.mean(x[k] for x in pos.values()) for k in next(iter(pos.values()))}),pos
def paired(a,b,groups):
    keys=sorted(set(groups[i] for i in a))
    assert a.keys()==b.keys()
    rng=random.Random(252)
    blocks=[[a[k]['ndcg']-b[k]['ndcg'] for k in a if groups[k]==g] for g in keys]
    samples=sorted(statistics.mean(v for group in rng.choices(blocks,k=len(keys)) for v in group) for _ in range(10000))
    return dict(delta=statistics.mean(v for block in blocks for v in block),topics=len(keys),low=samples[249],high=samples[9749])
if __name__=='__main__':
    base=Path(os.environ['BASE'])
    groups=json.loads((base/'dev-chunks.json').read_bytes())
    summary={}
    for path in sorted(base.glob('dev-*-ranks.json')):
        arm=path.name.split('-')[1]
        summary[arm]={}
        for name,methods in json.loads(path.read_bytes()).items():
            gold={r['id']:r['grades'] for r in groups[name]['queries']}
            results={k:evaluate(rows,gold)[0] for k,rows in methods.items()}
            summary[arm][name]=results
            print(arm,name,*(k+'='+str(round(m['ndcg'],3)) for k,m in results.items()))
    with (base/'development-summary.json').open('w') as f:json.dump(summary,f,indent=2)
