"""Read the independent key only after predictions have a committed hash."""
import json,os,math,hashlib
from pathlib import Path
from collections import Counter
from decimal import Decimal as D
base=Path(os.environ['BASE'])
root=Path('research/r25c')
store=base/'runs/closed'
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def load(p,h):
    assert digest(p)==h
    return json.loads(p.read_bytes())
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
def analyze(rows,graph,bills):
    assert len({r['k'] for r in rows})==len(rows)
    out=dict(assigned=len(rows),admitted=graph['admitted'],local=quality(rows,lambda r:r['local']))
    if bills:out['direct']=quality(rows,lambda r:r['live'])
    sample=[r for r in rows if r['id'] in costs]
    out['billedSample']=dict(n=len(sample),quality=quality(sample,lambda r:r['live']))
    price=sum((costs[r['id']] for r in sample),D(0))
    def cost(items):
        spent=sum((costs.get(r['id'],D(0)) for r in items),D(0))
        ok=sum(r['label']==r['live'] and r['label'] in positive for r in items)
        return dict(correctPositive=ok,rub=str(spent),rubPerCorrectPositive=str(spent/ok) if ok else None)
    out['paid']=cost(sample)
    out['routes']={}
    for route in ['full','focus','six','adaptive','semantic','indexed','deep','all']:
        keys={k for k,v in graph['routes'].items() if v.get(route)}
        known=[r for r in rows if r['k'] in keys]
        counts=Counter(r['label'] for r in known)
        for r in known:assert r['local']==graph['routes'][r['k']]['local']
        metric=lambda field:quality(rows,lambda r:r[field] if r['k'] in keys else 'missing')
        retrieved={c:interval(counts[c],sum(r['label']==c for r in rows)) for c in positive}
        out['routes'][route]=dict(pairs=len(keys),judged=len(known),unjudged=len(keys)-len(known),byClass=dict(counts),
          nonTarget=counts['related']+counts['unrelated'],retrieved=retrieved,local=metric('local'),
          live=metric('live') if bills else None,observedCost=cost(known),manualReviews=len(keys),
          projectedRubAtMean=str(sum(costs.values())*len(keys)/len(costs)) if costs else None)
    return out
def key(a,b):return str(min(a,b))+':'+str(max(a,b))
def main():
    global costs
    plan=json.loads((root/'plan.json').read_bytes())
    proof=json.loads((root/'freeze.json').read_bytes())['proof']
    assert proof['files']['scripts/r25c/score.py']==digest(Path(__file__))
    local=load(store/'local.json',plan['local'])
    preds=load(store/'predictions.json',(root/'predictions.sha256').read_text().strip())
    queue=load(base/'secure/audit.json',plan['queue'])
    assert [r['id'] for r in queue]==[r['id'] for r in preds]
    live={r['id']:r['label'] for r in preds}
    ledger=json.loads((root/'ledger.json').read_bytes())
    costs={preds[r['slot']-1]['id']:D(r['billed']) for r in ledger['attempts'] if r['phase']=='audit' and r['settled']}
    assert len(live)==len(preds) and set(costs)<=set(live)
    def data(name):return load(base/'independent'/name,proof['hashes'][name])
    def ids(values):
        rows={c['id']:i for i,c in enumerate(values)}
        assert len(rows)==len(values)
        return rows
    cards=data('collection.json')
    index=ids(cards)
    links={r['id']:r for r in data('links.json')}
    inputs={r['id']:r for r in data('inputs.json')}
    assert len(links)==len(inputs)==120
    rows=[]
    for row in data('gold.json'):
        uid=row['id']
        a,b=[index[links[uid][side+'Id']] for side in ['left','right']]
        for side,i in zip(['left','right'],[a,b]):
            assert all(inputs[uid][side][k]==cards[i][k] for k in ['question','answer'])
        rows.append(dict(id=uid,k=key(a,b),label=row['label'],lang=row['lang'],local=local['direct'][uid],live=live.get(uid,'invalid')))
    for c in [*positive,'unrelated','related']:
        assert Counter(r['lang'] for r in rows if r['label']==c)==dict(ru=12,en=12,mixed=6)
    assert len(rows)==len({r['id'] for r in rows})==120
    result=dict(primary=analyze(rows,local['primary'],True))
    for name in ['dense','mixed']:
        small=[]
        compact=ids(data(name+'.json'))
        group=local['groups'][name]
        for row in data(name+'-gold.json'):
            a,b=compact[row['leftId']],compact[row['rightId']]
            assert a!=b and row['label'] in [*positive,'related','unrelated']
            k=key(a,b)
            small.append(dict(id=name+'-'+k,k=k,label=row['label'],local=group['local'][k],live='unassigned'))
        assert len(small)==len(compact)*(len(compact)-1)//2
        result[name]=dict(analyze(small,group['graph'],False),notes=group['notes'])
    route=local['primary']['routes']
    result['languages']={lang:quality([r for r in rows if r['lang']==lang],lambda r:r['live'] if route.get(r['k'],{}).get('indexed') else 'missing')
        for lang in ['ru','en','mixed']}
    with (root/'independent.json').open('x') as f:json.dump(result,f,indent=2);f.write('\n')
if __name__=='__main__':main()
