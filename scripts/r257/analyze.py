"""Analyse whole profiles, never treat ten repeated actions as ten independent starts."""
import math, os, random, statistics as stats, sys
from pathlib import Path
from aa import root, read, save, design, digest
assert __debug__
sizes=(1000,5000,10000)
metrics=('readyMs','scanMs','filterMs','queueMs','startMs','gradeMs','ordinaryMs','openMs')
median=stats.median
def corr(x,y):
    # Average ranks for ties, including zero host-pressure samples.
    def ranks(v):
        return [sum(t<k for t in v)+(1+v.count(k))/2 for k in v]
    if len(set(x))<2 or len(set(y))<2:return None
    return round(stats.correlation(ranks(x),ranks(y)),5)
def samples(row,key):
    if key=='readyMs':return [row[key]]
    p=row['perf']
    if key=='ordinaryMs':return [a['gradeMs'] for a in p['daily']]
    if key in ('filterMs','queueMs'):return [a[key] for a in p['warm']]
    return [p[key]]
def ratio(a,b):return b/a if a>0 else None
def summarize(raw):
    rows=raw['observations']
    plan=read(root/'order.json')
    assert plan==design() and len(rows)==90
    pin=raw['manifest']
    for path,h in pin['scripts'].items():assert digest(path)==h
    for v in ['r255','r256']:
        old=read('research/'+v+'/native/installer.json')
        assert pin['assets']==old['assets'] and pin['zip']==old['sha256']
    for k,r in enumerate(rows):
        n,j,order=plan[k//3]
        assert (r['index'],r['block'],r['trial'],r['count'],r['label'])==(k,k//3,j,n,order[k%3])
        if r['status']!='complete':continue
        assert r['exit']==0 and sum(r['phases'].values())==r['readyMs'] and r['perf']['count']==n
        assert r['hashes']==({} if r['label']=='empty' else {'candidate/'+p:h for p,h in pin['assets'].items()})
    failed=[r['index'] for r in rows if r['status']!='complete']
    completed=[r for r in rows if r['status']=='complete' and r['label']!='empty']
    assert len({r['sha256'] for r in completed})==len(completed)
    result=dict(complete=not failed,failed=failed,scales={},highBlocks=sum(r['gate'][-1]['high'] for r in rows[::3] if 'gate' in r))
    rng=random.Random(257)
    perm=random.Random(1257)
    count=10000
    alarms=[False]*count
    cold=[False]*count
    for n in sizes:
        cases=[r for r in rows if r['count']==n]
        target=len(cases)//3
        available=[r for r in cases if r['status']=='complete']
        assert len({r['fixture'] for r in available})==1
        groups=[cases[k:k+3] for k in range(0,len(cases),3) if all(r['status']=='complete' for r in cases[k:k+3])]
        cases=[r for g in groups for r in g]
        pairs=[[r for r in group if r['label']!='empty'] for group in groups]
        trials=len(groups)
        A,B,E=([r for r in cases if r['label']==arm] for arm in ('A','B','empty'))
        assert len(A)==len(B)==len(E)==trials
        def mid(group,key='readyMs'):
            return median(v for r in group for v in samples(r,key))
        observed={}
        # Descriptive only if any slot is missing. Bound its median contribution at 0 and +infinity.
        for key in metrics:
            med,bounds=[],[]
            for arm in ('A','B'):
                sub=[r for r in available if r['label']==arm]
                med.append(mid(sub,key))
                vals=[v for r in sub for v in samples(r,key)]
                missing=target-len(sub)
                bounds.append([median(vals+[v]*(missing*len(samples(sub[0],key)))) for v in (0,math.inf)])
            a,b=med
            observed[key]=dict(A=a,B=b,ratio=ratio(a,b),inverse=ratio(b,a),pairedRatio=ratio(mid(A,key),mid(B,key)),
                bounds=[ratio(bounds[0][1],bounds[1][0]),ratio(bounds[0][0],bounds[1][1])])
        values=[]
        for _ in range(count):
            indices=rng.choices(range(trials),k=trials)
            values.append(median(B[j]['readyMs'] for j in indices)/median(A[j]['readyMs'] for j in indices))
        values.sort()
        interval=[values[count//40],values[-1-count//40]]
        phases={lab:{k:median(r['phases'][k] for r in group) for k in group[0]['phases']}|dict(readyMs=mid(group))
            for lab,group in [('A',A),('B',B),('empty',E)]}
        both=[r for pair in pairs for r in pair]
        position=[mid([r for r in both if r['index']%3==p]) for p in range(3)]
        order={earlier:median(b['readyMs']/a['readyMs'] for a,b in zip(A,B)
            if (a['index']<b['index'])==(earlier=='A')) for earlier in ('A','B')}
        y=[r['readyMs'] for r in both]
        x={k:[r['before'][k] for r in both] for k in ('load','MemAvailable','Cached','SwapFree','Dirty')}
        x.update({k:[r['after']['vm'][k]-r['before']['vm'][k] for r in both] for k in both[0]['before']['vm']})
        x.update({k+'Psi':[r['before']['pressure'][k] for r in both] for k in ('cpu','memory','io')})
        x.update(index=[r['index'] for r in both],empty=[e['readyMs'] for e in E for _ in range(2)])
        rho={k:corr(v,y) for k,v in x.items()}
        bins=[[j for j,e in enumerate(E) if e['index']%3==p] for p in range(3)]
        # Keep the incomplete assignment fixed. Balance using the observed counts in the other blocks.
        firstCounts=[sum(pairs[j][0]['label']=='A' for j in b) for b in bins]
        # Reuse the calculation when the balanced assignment repeats.
        inputs={m:[[samples(r,m) for r in pair] for pair in pairs] for m in metrics}
        counts=dict.fromkeys(metrics,0)
        cache={}
        for i in range(count):
            first=frozenset(j for b,m in zip(bins,firstCounts) for j in perm.sample(b,m))
            if first not in cache:
                flags=[]
                for key,items in inputs.items():
                    a,b=[median(v for j,pair in enumerate(items) for v in pair[(j in first)==flip]) for flip in (False,True)]
                    if a<=0 or b/a>1.2:flags.append(key)
                cache[first]=flags
            for key in cache[first]:
                alarms[i]=True
                if key=='readyMs':cold[i]=True
                counts[key]+=1
        result['scales'][n]=dict(pairedBlocks=trials,available=len(available),gate=observed,bootstrap95=interval,phases=phases,byPosition=position,earlier=order,
            rho=rho,initMs=median(r['perf']['initMs'] for r in both),alarmCounts=counts,distinctOrders=len(cache),
            availableKiB=[min(x['MemAvailable']),max(x['MemAvailable'])],maxMs=max(y))
    result.update(draws=count,anyAlarm=sum(alarms)/count,coldAlarm=sum(cold)/count)
    result['above']=[[n,k] for n,s in result['scales'].items() for k,v in s['gate'].items() if v['ratio'] is None or v['ratio']>1.2]
    result['reliable']=not failed and not result['above'] and result['anyAlarm']<=.05 and all(s['bootstrap95'][0]>=1/1.2 and s['bootstrap95'][1]<=1.2 for s in result['scales'].values())
    return result
if __name__=='__main__':
    raw=root/'observations.json'
    if sys.argv[1:]==['collect']:
        folder=Path(os.environ['BASE'])/'runs'
        save(raw,dict(manifest=read(folder/'manifest.json'),observations=[read(folder/f'obs-{k:02}.json') for k in range(90)]))
    data=summarize(read(raw))
    out=root/'aa.json'
    if sys.argv[1:]==['collect']:save(out,data)
    else:
        import json
        assert read(out)==json.loads(json.dumps(data))
    print({k:v for k,v in data.items() if k!='scales'})
