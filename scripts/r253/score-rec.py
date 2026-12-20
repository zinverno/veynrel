"""One vote per pair. Retrieval misses and rejected outputs count in every end-to-end denominator."""
from pathlib import Path
import math,json,random,statistics
from collections import Counter
root=Path('research/r253')
def read(p):return json.loads((root/(p+'.json')).read_bytes())
def interval(k,n):
    if not n:return dict(k=k,n=n,value=None,wilson95=None)
    p=k/n
    z=1.96
    t=z*z/n
    mid=(p+t/2)/(1+t)
    margin=z*math.sqrt((p*(1-p)+t/4)/n)/(1+t)
    return dict(k=k,n=n,value=p,wilson95=[max(0,mid-margin),min(1,mid+margin)])
positive=['duplicate','conflict']
def quality(rows,pred):
    result={}
    for c in positive:
        tp=sum(r['label']==c==pred(r) for r in rows)
        p=interval(tp,sum(pred(r)==c for r in rows))
        r=interval(tp,sum(row['label']==c for row in rows))
        result[c]=dict(precision=p,recall=r,passed=(p['value'] or 0)>=.95 and (r['value'] or 0)>=.85)
    result['confusion']={c:dict(Counter(pred(r) for r in rows if r['label']==c)) for c in positive+['related','unrelated']}
    return result
def clustered(rows,kind,field):
    # Resample whole author topics. Intervals describe pointwise sensitivity.
    rng=random.Random(253)
    blocks=[]
    for group in sorted({r['topic'] for r in rows}):
        rr=[r for r in rows if r['topic']==group]
        blocks.append((sum(x['label']==x['chain']==kind for x in rr),sum(x[field]==kind for x in rr)))
    values=[]
    for _ in range(5000):
        draws=rng.choices(blocks,k=len(blocks))
        n=sum(b for a,b in draws)
        if n:values.append(sum(a for a,b in draws)/n)
    values.sort()
    return dict(blocks=len(blocks),defined=len(values),low=values[len(values)//40],high=values[-1-len(values)//40]) if values else None
def score(name,phase):
    rows=read('panel/'+name+'-gold')
    ids=[c['id'] for c in read('panel/'+name+'-cards')]
    pos={r['id']:sorted([ids.index(r[k]) for k in ('leftId','rightId')]) for r in read('panel/'+name+'-pairs')}
    out={x['id']:x['label'] for x in read(phase+'-outputs')['out']}
    assert len(pos)==len(out)==len(rows)==len(set(tuple(t) for t in pos.values()))==120
    audit={r['id']:r['label'] for r in read('panel/check-'+name)}
    for r in rows:
        k=r['id']
        r.update(key=':'.join(map(str,pos[k])),prediction=out[k])
    routes=read('routes')[name]
    report=dict(direct=quality(rows,lambda r:r['prediction']),reviewed=len(audit),disagreements=[r['id'] for r in rows if r['id'] in audit and r['label']!=audit[r['id']]])
    for method in ('all','priority'):
        chosen=set(routes[method])
        for r in rows:r['chain']=r['prediction'] if r['key'] in chosen else 'missed'
        chain=quality(rows,lambda r:r['chain'])
        hits=[x for x in rows if x['key'] in chosen]
        chain.update(candidates=len(chosen),unknown=len(chosen)-len(hits),irrelevant=sum(x['label'] not in positive for x in hits))
        for c in positive:
            chain[c]['retrieval']=interval(sum(x['label']==c for x in hits),sum(x['label']==c for x in rows))
            chain[c]['cluster']={k:clustered(rows,c,f) for k,f in [('precision','chain'),('recall','label')]}
        report[method]=chain
    report['languages']={lang:quality([r for r in rows if r['lang']==lang],lambda r:r['chain']) for lang in sorted({r['lang'] for r in rows})}
    report['errors']=[{k:x[k] for k in ('id','topic','label','prediction','chain')} for x in rows if x['label']!=x['chain'] and (x['label'] in positive or x['chain'] in positive)]
    return report
if __name__=='__main__':
    data={n:score(n,p) for n,p in [('rec','audit'),('dense','dense')]}
    for name,r in data.items():
        print(name,r['reviewed'],len(r['disagreements']))
        for key in ['direct','priority','all']:
            print(key,r[key].get('unknown'),[(x,r[key][x]['precision']['k'],r[key][x]['precision']['n'],r[key][x]['recall']['n'],r[key][x].get('retrieval',{}).get('k')) for x in positive])
    with (root/'rec-score.json').open('x') as out:json.dump(data,out,ensure_ascii=False,indent=2)
