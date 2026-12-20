"""One system per row. All conditional routes use only already billed outputs."""
import subprocess,json,statistics,runpy,sys,math
from pathlib import Path
from decimal import Decimal
root=Path('research/r255')
def read(name):return json.loads((root/(name+'.json')).read_bytes())
prior=runpy.run_path('scripts/r253/score-rec.py')
quality,clustered=prior['quality'],prior['clustered']
positive=prior['positive']
cards=read('../r253/panel/rec-cards')
ids=[c['id'] for c in cards]
pairs=read('../r253/panel/rec-pairs')
gold={r['id']:r for r in read('../r253/panel/rec-gold')}
routes=read('../r253/routes')['rec']
assert len(ids)==len(set(ids))==240 and len(pairs)==len(gold)==120
def votes(phase):
    rows=json.loads(subprocess.check_output(['node','scripts/r255/pairs.mjs',phase,'offline']))
    assert [x['id'] for x in rows]==[x['id'] for x in pairs]
    return {r['id']:r['label'] for r in rows}
combined,dup,conf=map(votes,['joint','dupe','conflict'])
current={r['id']:r['guarded'] for r in read('../r254/diagnosis')}
assert list(current)==[p['id'] for p in pairs]
ledger=read('ledger')['rows']+read('../r253/ledger')['rows']
bills={(x['phase'],x['slot']):x for x in ledger if x['phase'] in ['joint','dupe','conflict','audit']}
assert len(bills)==480
def split(d,c):
    if 'invalid' in [d,c] or (d in positive and c in positive):return 'invalid'
    return d if d in positive else c
assert split('duplicate','conflict')=='invalid' and split('related','conflict')=='conflict' and split('invalid','conflict')=='invalid'
def evaluate(arm):
    rows=[]
    for i,p in enumerate(pairs,1):
        k=p['id']
        a,b=[ids.index(p[f]) for f in ('leftId','rightId')]
        key=':'.join(map(str,sorted([a,b])))
        if arm=='current':label=current[k]; phases=['audit']
        elif arm=='split':label=split(dup[k],conf[k]);phases=['dupe','conflict']
        else:
            label=combined[k];phases=['joint']
            exact=all(cards[a][f] and cards[a][f]==cards[b][f] for f in ('question','answer'))
            if arm=='confirm' and label in positive and not exact:
                other=dup[k] if label=='duplicate' else conf[k]
                phases.append('dupe' if label=='duplicate' else 'conflict')
                if other!=label:label='invalid' if other=='invalid' else 'related'
        used=[bills[f,i] for f in phases]
        rows.append(dict(id=k,label=gold[k]['label'],topic=gold[k]['topic'],key=key,
           vote=label,phases=phases,invalid=sum(x[k]=='invalid' for x in ([dup,conf] if arm=='split' else [current] if arm=='current' else [combined]+([dup if phases[-1]=='dupe' else conf] if len(phases)>1 else []))),
           price=str(sum(Decimal(x['exposure']) for x in used)),ms=sum(x['ms'] for x in used)))
    def score(pool):
        candidates=set(routes[pool]) if pool!='direct' else {r['key'] for r in rows}
        sent=[r for r in rows if r['key'] in candidates]
        data=[dict(r,chain=r['vote'] if r['key'] in candidates else 'missed') for r in rows]
        m=quality(data,lambda r:r['chain'])
        delays=sorted(r['ms'] for r in sent)
        m.update(price=str(sum(Decimal(x['price']) for x in sent)),calls=sum(len(r['phases']) for r in sent),
            median=statistics.median(delays),p95=delays[math.ceil(.95*len(delays))-1],
            rejected=sum(x['chain']=='invalid' for x in data),invalidResponses=sum(x['invalid'] for x in sent),
            known=len(sent),unknown=len(candidates)-len(sent),retrieved=sum(r['label'] in positive for r in sent))
        for c in positive:
            m[c]['cluster']={k:clustered(data,c,f) for k,f in [('precision','chain'),('recall','label')]}
        return m
    scores={g:score(g) for g in ('direct','priority','all')}
    scores['pass']=all(scores[g][c]['passed'] for g in scores for c in positive)
    scores['decisions']=rows
    return scores
scores={a:evaluate(a) for a in ('current','joint','split','confirm')}
for a,res in scores.items():
    d=res['direct']
    print(a,res['pass'],[(d[c]['precision']['k'],d[c]['precision']['n'],d[c]['recall']['n']) for c in positive],d['rejected'],d['calls'],d['price'],d['median'],d['p95'])
    assert res['priority']['retrieved']==res['all']['retrieved']==60
if sys.argv[1:]==['save']:
    with (root/'rec-score.json').open('x') as out:json.dump(scores,out,indent=2)
else:assert scores==read('rec-score')
