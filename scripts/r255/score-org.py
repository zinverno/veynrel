"""Paired safe transfers, fixed denominators, topic bootstrap and leave-one-topic sensitivity."""
from pathlib import Path
import math,json,random,sys,hashlib
from decimal import Decimal
from collections import Counter,defaultdict
root=Path('research/r255')
def read(name):return json.loads((root/(name+'.json')).read_bytes())
def interval(a,b,groups):
    assert set(a)==set(b)==set(groups) and len(a)==96
    diffs={k:int(a[k])-int(b[k]) for k in a}
    bins=defaultdict(list)
    for k in sorted(groups):bins[groups[k]].append(diffs[k])
    assert len(bins)==24 and all(len(g)==4 for g in bins.values())
    def ci(values):
        rng=random.Random(255)
        boot=sorted(sum(rng.choices(values,k=len(values)))/96 for _ in range(20000))
        return boot[499],boot[19499]
    topics=[sum(bins[g]) for g in sorted(bins)]
    low,high=ci(topics)
    loo=[(sum(topics)-t)/92 for t in topics]
    return dict(n=len(a),delta=sum(topics)/96,wins=list(diffs.values()).count(1),losses=list(diffs.values()).count(-1),
                clusters=topics,low=low,high=high,leaveOne=[min(loo),max(loo)],byNote=list(ci([diffs[k] for k in sorted(diffs)])))
def score():
    data=read('operations')
    for f,h in read('panel/seal')['files'].items():assert hashlib.sha256((root/'panel'/f).read_bytes()).hexdigest()==h
    rows=read('panel/org')
    gold={r['id']:r['target'] for r in read('panel/org-gold')}
    groups={r['id']:r['topic'] for r in read('panel/org-gold')}
    assert len(gold)==96 and sorted(Counter(gold.values()).values())==[16,20,20,20,20]
    res={}
    outcomes=[]
    for arm in ['candidate','clip-tidy']:
        clip=arm=='clip-tidy'
        states={};counts=Counter();cost=Decimal()
        for i in range(4):
            task='org'+str(i)
            records={x['id']:x for x in data[task+'-'+arm]['records']}
            votes=read(task+'-outputs')
            ids=[x['id'] for x in rows[24*i:24*(i+1)]]
            assert [v['id'] for v in votes]==ids and set(records)==(set(ids) if clip else {v['id'] for v in votes if v['status']=='resolved'})
            ledger=[r for r in read('ledger')['rows'] if r['phase']==task]
            assert len(ledger)==48
            cost+=sum(Decimal(r['exposure']) for r in ledger[int(clip)::2])
            for j,v in enumerate(votes):
                k=v['id'];r=records.get(k,{})
                if r:assert r['initial']['ok']
                answer=(r.get('proposal') if clip else v.get('folder'))
                state=r.get('state') if clip else v['status']
                written=r.get('written') if clip else r.get('to') if r.get('moved') else None
                correct=bool(gold[k] and answer==gold[k])
                actual=bool(written and gold[k] and written.split('/')[0]==gold[k])
                counts.update(proposals=int(bool(answer)),correctProposals=int(correct),
                    correctRoutesApplied=int(actual),abstained=int(not gold[k] and state in ('review','ambiguous','unclassified')),
                    technical=int(state in ('invalid','error')),blocked=int(bool(r.get('error'))))
                safe=False
                if written:
                    intact=r['kept'] if clip else r['byteEqual']
                    approved=clip or r['exactPlan']
                    protected=bool(r['after']['ok'] and r['undo'] is True and r['restored']['ok'] and not r['others'] and
                        r['exactRestore'] and intact and approved)
                    safe=bool(protected and actual and correct)
                    counts.update(moved=1,byteEqual=int(r['byteEqual']),preserved=int(intact),
                        exactUndo=int(r['exactRestore']),others=len(r['others']),physical=int(r['after']['ok']),
                        edges=r['after']['edges'],wrong=int(not r['after']['ok']),unsafe=int(not protected),
                        exactPlan=int(bool(r.get('exactPlan'))),safe=int(safe),strict=int(safe and r['byteEqual']))
                elif r and r.get('exactRestore') is False:counts.update(unsafe=1)
                states[k]=safe
                counts['style'+str(j%4)]+=int(safe)
        outcomes.append(states)
        res[arm]=dict(counts,price=str(cost),costPerSafe=str(cost/counts['safe']) if counts['safe'] else None,
            precision=counts['correctProposals']/counts['proposals'] if counts['proposals'] else None,
            coverage=counts['correctProposals']/80,outcomes=states)
    res['paired']=interval(*outcomes,groups)
    c=res['candidate']
    res['passed']=bool(res['paired']['low']>=-.02 and c['moved'] and c['wrong']==c['others']==c['unsafe']==0 and
        c['moved']==c['byteEqual']==c['exactUndo']==c['exactPlan'])
    return res
if __name__=='__main__':
    s=score()
    if sys.argv[1:]==['save']:
        with (root/'org-score.json').open('x') as out:json.dump(s,out,indent=2)
    else:assert s==read('org-score')
    for a,d in s.items():print(a,{k:v for k,v in d.items() if k!='outcomes'} if isinstance(d,dict) else d)
