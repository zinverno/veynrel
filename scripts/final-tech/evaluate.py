"""One recorded response per pair and the original MiniLM masks. No network."""
import json,sys
from pathlib import Path
sys.path.insert(0,'scripts/r256')
import score
root=Path('research/final-tech')
def metrics(rows,routes):
    assert len(rows)==len({r['key'] for r in rows})==120
    result={}
    for mode in ('direct','priority','all'):
        keys={r['key'] for r in rows} if mode=='direct' else set(routes[mode])
        cases=[dict(r,chain=r['vote'] if r['key'] in keys else 'missed') for r in rows]
        m=score.lib['quality'](cases,lambda r:r['chain'])
        hits=[r for r in cases if r['key'] in keys]
        m.update(known=len(hits),unknown=len(keys)-len(hits),missed=120-len(hits),
                 rejected=sum(r['chain']=='invalid' for r in cases),
                 reasons=dict(score.Counter(r['reason'] for r in hits)))
        assert m['unknown']>=0
        for c in score.positive:
            item=m[c]
            tp=item['precision']['k']
            pred=item['precision']['n']
            gold=item['recall']['n']
            assert gold in (12,30) and item['passed']==bool(pred and 100*tp>=95*pred and 100*tp>=85*gold)
            item.update(tp=tp,fp=pred-tp,fn=gold-tp,f1=2*tp/(gold+pred),
                retrieved=score.lib['interval'](sum(r['label']==c for r in hits),gold),
                topic95={k:score.lib['clustered'](cases,c,f) for k,f in [('precision','chain'),('recall','label')]})
        result[mode]=m
    result['passed']=all(result[k][c]['passed'] and result[k][c]['retrieved']['value']==1
                         for k in ('direct','all','priority') for c in score.positive)
    return result

def main():
    before=score.read('baseline')
    votes=json.loads((root/'votes.json').read_bytes())
    summary={}
    for name in ('dev','stability','dense'):
        keys,labels,routes=score.dataset(name)
        rows=[]
        for prev,v in zip(before[name]['decisions'],votes[name]['votes'],strict=True):
            i=v['id']
            assert i==prev['id'] and prev['key']==keys[i] and prev['label']==labels[i]['label']
            rows.append(dict(**v,key=keys[i],label=prev['label'],topic=prev['topic'],previous=prev['vote'],oldReason=prev['reason']))
        m=metrics(rows,routes)
        if name=='dense':assert not m['all']['unknown']
        for field in ('direct','priority','all'):
            for c in score.positive: assert m[field][c]['retrieved']==before[name][field][c]['retrieved']
        diff=[r for r in rows if r['vote']!=r['previous']]
        m.update(changed=len(diff),fixed=sum(r['vote']==r['label'] for r in diff),
                 spoiled=sum(r['previous']==r['label'] for r in diff),
                 removedFalseClaims=sum(r['previous'] in score.positive and r['label']!=r['previous'] and r['vote']=='invalid' for r in diff),
                 rejectedDelta=m['direct']['rejected']-before[name]['direct']['rejected'])
        print(name,m['passed'],m['changed'],m['spoiled'],m['direct']['reasons'])
        for c in score.positive:
            print(c,[tuple(m[k][c][i] for i in ('tp','fp','fn')) for k in ('direct','priority','all')])
        summary[name]=m
        for row,v in zip(rows,votes[name]['votes'],strict=True):
            v.update({k:row[k] for k in ('previous','oldReason','label')})
    for key,data in [('scores',summary),('decisions',votes)]:
        path=root/(key+'.json')
        if sys.argv[1:]==['save']:
            with path.open('x') as out:json.dump(data,out,indent=2);out.write('\n')
        else:assert json.loads(path.read_bytes())==data
if __name__=='__main__':main()
