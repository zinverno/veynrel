"""Recompute all 24 original ratios without starting Obsidian or using a network."""
from pathlib import Path
import math,random,statistics,sys,json
from trials import cases,load,save,first
assert __debug__
measures=('readyMs','scanMs','filterMs','queueMs','startMs','gradeMs','ordinaryMs','openMs')
def collect(folder):
    assert first(folder)==90
    pin=load(folder/'design.json')
    assert pin['cases']==cases
    rows=[]
    for i,case in enumerate(cases):
        row=load(folder/('intent-%02d.json'%i))
        assert i==row['slot'] and [row[k] for k in ('count','trial','arm')]==case
        file=folder/('finish-%02d.json'%i)
        if file.exists():row.update(load(file))
        else:
            row.update(status='interrupted')
            log=folder/('slot-%02d.log'%i)
            if log.exists() and log.stat().st_size:
                ready=Path(log.read_text().splitlines()[0])/'veynrel-control/ready.json'
                if ready.exists():row.update(load(ready))
        rows.append(row)
    return dict(design=pin,gates=[load(folder/('gate-%02d.json'%j)) for j in range(30)],rows=rows)
def values(row,m):
    if m=='readyMs':return [row[m]]
    stats=row['stats']
    if m=='ordinaryMs':return [x['gradeMs'] for x in stats['daily']]
    if m in ('filterMs','queueMs'):return [x[m] for x in stats['warm']]
    return [stats[m]]
def ratio(a,b):
    if a is None or not b:return None
    return a/b
def analyze(raw):
    rows=raw['rows']
    assert [[r[k] for k in ('count','trial','arm')] for r in rows]==cases==raw['design']['cases']
    ok=[r for r in rows if r['status']=='complete']
    output=dict(complete=len(ok),ready=sum('readyMs' in r for r in rows),phases=[],criteria=[],highLoad=sum(g[-1]['high'] for g in raw['gates']))
    rng=random.Random(255)
    med=statistics.median
    for n,wanted in [(1000,18),(5000,6),(10000,6)]:
        arms={arm:{r['trial']:r for r in ok if r['count']==n and r['arm']==arm} for arm in ('empty','redesign','candidate')}
        matched=sorted(set.intersection(*(set(g) for g in arms.values())))
        for arm,group in arms.items():
            items=list(group.values())
            phase={k:med(r['phases'][k] for r in items) for k in items[0]['phases']} if items else {}
            output['phases'].append(dict(n=n,arm=arm,count=len(items),readyMs=med(r['readyMs'] for r in items) if items else None,**phase))
        samples=[rng.choices(matched,k=len(matched)) for _ in range(10000)] if matched else []
        for m in measures:
            both=[{k:values(r,m) for k,r in arms[arm].items()} for arm in ('candidate','redesign')]
            def metric(group,index):
                vals=[x for k in index for x in group[k]]
                return med(vals) if vals else None
            a,b=(metric(g,g) for g in both)
            point=ratio(a,b)
            draws=[ratio(metric(both[0],pick),metric(both[1],pick)) for pick in samples]
            xs=sorted(x for x in draws if x is not None)
            bounds=[xs[math.floor(len(xs)*.025)],xs[math.ceil(len(xs)*.975)-1]] if xs else None
            output['criteria'].append(dict(n=n,metric=m,candidate=a,redesign=b,ratio=point,blocks=len(matched),
              interval=bounds,defined=len(xs),passRatio=point is not None and point<=1.2 and len(matched)==wanted))
    assert len(output['criteria'])==24
    output['passed']=sum(r['passRatio'] for r in output['criteria'])
    output['status']='PASS' if output['passed']==24 and len(ok)==90 else 'FAIL'
    return output
if __name__=='__main__':
    source,dest=map(Path,sys.argv[1:])
    if source.is_dir():
        raw=collect(source)
        save(dest.with_name('raw.json'),raw)
    else:raw=load(source)
    result=analyze(raw)
    if dest.exists():assert load(dest)==result
    else:save(dest,result)
    print(result['status'],result['passed'],result['complete'])
