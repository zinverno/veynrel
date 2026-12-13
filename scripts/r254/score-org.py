"""Operations are paired by note. No imputation for an unissued or invalid route."""
from pathlib import Path
from decimal import Decimal
import json,random,math
root=Path('research/r254')
def read(name):return json.loads((root/(name+'.json')).read_bytes())
def interval(a,b):
    keys=sorted(a)
    assert a.keys()==b.keys() and len(keys)==20
    differences=[int(a[k])-int(b[k]) for k in keys]
    rng=random.Random(254)
    samples=sorted(sum(rng.choices(differences,k=20))/20 for _ in range(20000))
    x,y=differences.count(1),differences.count(-1)
    return dict(delta=sum(differences)/20,low=samples[499],high=samples[19499],wins=x,losses=y,
        exactTwoSided=min(1,2*sum(math.comb(x+y,i) for i in range(min(x,y)+1))/2**(x+y)))
def score():
    data=read('operations')
    result={}
    for task in ('linked','mixed','transfer'):
        prior=task!='transfer'
        prefix='../r253/' if prior else ''
        gold={r['id']:r['target'] for r in read(prefix+('panel/org-gold' if prior else 'panel/org'))}
        assert len(gold)==20 and sum(bool(v) for v in gold.values())==16
        votes=read(prefix+'organization-outputs')
        ledger=[r for r in read(prefix+'ledger')['rows'] if r['phase']=='org']
        assert len(ledger)==40
        result[task]=group={}
        scores=[];strict=[]
        for i,arm in enumerate(['candidate','clip-tidy']):
            entries=data[task+'-'+arm]['records']
            rows=entries if i else votes
            answers={r['id']:r.get('folder') if not i else r.get('written','').split('/')[0] for r in rows}
            assert len(rows)==len(gold) and answers.keys()==gold.keys()
            assert len(entries)==len(set(r['id'] for r in entries))
            assert i or {r['id'] for r in entries}=={r['id'] for r in votes if r['status']=='resolved'}
            for r in entries:
                if not i and r.get('to'):assert r['to'].split('/')[0]==answers[r['id']]
            answered=sum(bool(v) for v in answers.values())
            correct=sum(bool(v) and v==answers[k] for k,v in gold.items())
            abstain=sum(not gold[r['id']] and r.get('status',r.get('state')) in ('unclassified','ambiguous','review') for r in rows)
            assigned=[r for r in entries if r.get('written' if i else 'moved')]
            safe={k:False for k in gold}
            physical={k:False for k in gold}
            refs=4 if task=='mixed' else 1
            for r in assigned:
                k=r['id']
                safe[k]=bool(gold[k]) and gold[k]==answers[k] and r['resolved'] and (r['kept'] if i else r['byteEqual']) and r['undo'] is True and (r['linkUndo'] if i else r['exactRestore'])
                physical[k]=bool(safe[k] and r['physical'] and r['references']==refs and r['linksRestored']==refs and not r['others'] and r['exactRestore'] and (i or r['exactPlan']))
            cost=sum(Decimal(x['exposure']) for x in ledger[i::2])
            n=sum(safe.values())
            scores.append(safe);strict.append(physical)
            group[arm]=dict(decisions=answered,precision=correct/answered if answered else None,correct=correct,coverage=correct/16,withheldOnAmbiguous=abstain,
                technical=sum(r.get('status')=='invalid' or r.get('state')=='error' for r in rows),moved=len(assigned),safe=n,physicalSafe=sum(physical.values()),
                byteEqual=sum(r['byteEqual'] for r in assigned),resolved=sum(r['resolved'] for r in assigned),
                exactUndo=sum(r['exactRestore'] for r in assigned),references=sum(r['references'] for r in assigned),
                wrong=sum(r['references']!=refs or not r['physical'] for r in assigned),
                others=sum(len(r['others']) for r in assigned),consentedDiff=None if i else sum(r['exactPlan'] for r in assigned),
                price=str(cost),newCost='0' if prior else str(cost),perSafe=str(cost/n) if n else None)
        group.update(paired=interval(*scores),physicalPaired=interval(*strict))
        print(task,group['candidate']['safe'],group['clip-tidy']['safe'],group['paired'])
    return result
if __name__=='__main__':
    data=score()
    with (root/'org-score.json').open('x') as out:json.dump(data,out,indent=2)
