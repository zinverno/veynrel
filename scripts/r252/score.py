"""One offline scoring pass, after committing hashes of every forecast."""
import os,json,hashlib,math,statistics
from collections import Counter
from decimal import Decimal as D
from pathlib import Path
from metrics import evaluate,paired
root=Path('research/r252')
def read(f):return json.loads((root/(f+'.json')).read_bytes())
sha=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
import sys
track=sys.argv[1]
assert track in ('rec','ret')
for p,h in read(track+'-outputs').items():assert sha(root/p)==h
assert sha(root/'panel/seal.json')==read('freeze')['seal']
for p,h in read('panel/seal')['files'].items():
    if p.startswith(track+'-'):assert sha(root/'panel'/p)==h
def write(name,data):
    with (root/(name+'.json')).open('x') as out:json.dump(data,out,indent=2,ensure_ascii=False)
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
if track=='rec':
    truth={r['id']:r for r in read('panel/rec-gold')}
    preds={r['id']:r['label'] for r in read('predictions')}
    idx=[c['id'] for c in read('panel/rec-cards')]
    routes=read('card-routes')['rec-cards']['routes']
    cases=read('panel/rec-pairs')
    assert len(cases)==len(truth)==len(preds)==120 and len(idx)==240
    rows=[]
    for r in cases:
        i,j=sorted(idx.index(r[key]) for key in ['leftId','rightId'])
        k=f'{i}:{j}'
        rows.append(dict(**truth[r['id']],k=k,live=preds[r['id']],local=routes.get(k,{}).get('local','missing')))
    assert len({r['k'] for r in rows})==120 and sorted(Counter(r['label'] for r in rows).values())==[30]*4
    ledger=read('ledger')
    costs=[D(r['exposure']) for r in ledger['rows'] if r['phase']=='audit']
    assert len(costs)==120
    out=dict(n=len(rows),direct=quality(rows,lambda r:r['live']),routes={})
    for name in ['quick','adaptive','deep1','deep3','deep5','expanded','qa1','qa3','qa5','q1','q3','q5','q8','transient']:
        selected={k for k,v in routes.items() if v.get(name)}
        def chosen(r):return r['k'] in selected
        def audit(r):return r['live'] if chosen(r) else 'missing'
        labeled=sum(map(chosen,rows))
        metric=quality(rows,audit)
        correct=sum(metric[k]['recall']['k'] for k in positive)
        spent=sum(c for r,c in zip(rows,costs,strict=True) if chosen(r))
        out['routes'][name]=dict(pairs=len(selected),known=labeled,unjudged=len(selected)-labeled,
            knownOther=sum(chosen(r) and r['label'] not in positive for r in rows),
            extraction={k:interval(sum(chosen(r) and r['label']==k for r in rows),30) for k in positive},
            local=quality(rows,lambda r:r['local'] if chosen(r) else 'missing'),live=metric,
            projectedAtSampleMean=str(sum(costs)*len(selected)/120),spentOnKnown=str(spent),perCorrectPositive=str(spent/correct) if correct else None)
    gate=out['routes']['transient']
    out['languages']={lang:quality([r for r in rows if r['lang']==lang],audit) for lang in sorted(set(r['lang'] for r in rows))}
    out['misses']=[dict(id=r['id'],truth=r['label'],live=r['live'],found=chosen(r)) for r in rows if audit(r)!=r['label'] and (r['label'] in positive or audit(r) in positive)]
    write('independent',out)
    for k in positive: print(k,[(m[k]['precision']['k'],m[k]['precision']['n'],m[k]['recall']['value']) for m in [out['direct'],gate['live']]],gate['extraction'][k]['k'])
    print(gate['pairs'],gate['unjudged'],gate['knownOther'])
    sys.exit()
qrels=read('panel/ret-gold')
gold={q['id']:q['grades'] for q in qrels}
topics={r['id']:r['topic'] for r in qrels}
assert len(gold)==32 and sum(not d for d in gold.values())==8
raw=read('retrieval')
detail={};summary={}
for arm,pred in raw.items():
    summary[arm],detail[arm]=evaluate(pred,gold)
    print(arm,round(summary[arm]['ndcg'],4),summary[arm]['empty'])
comparisons={}
for key in ['','-pool']:
    a='native-bge'+key
    b='miyo'+key
    comparisons[a]=paired(detail[a],detail[b],topics)
    comparisons[a]['sameTop10']=sum(x['paths']==y['paths'][:10] for x,y in zip(raw[a],raw['bge-hybrid'+key],strict=True))
    print(comparisons[a])
write('search',dict(arms=summary,paired=comparisons,perQuery=detail))
