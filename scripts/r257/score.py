"""Diagnostic upper bounds never become votes. Keep the two classes and panels separate."""
from aa import root, read, save
from collections import Counter
import sys
assert __debug__
positive=['duplicate','conflict']
def counts(rows,key):return dict(Counter(r[key] for r in rows if key in r))
def tally(rows,field,kind):
    tp=sum(r['gold']==kind==r.get(field) for r in rows)
    fp=sum(r.get(field)==kind!=r['gold'] for r in rows)
    n=sum(r['gold']==kind for r in rows)
    return dict(tp=tp,fp=fp,n=n)
def paired(name,rows,baseline):
    scope={'current-stability':'stability','current-dense':'dense','r255-current':'dev',
           'glm-dev':'dev','glm-dense':'dense','glm-stability':'stability'}[name]
    refs={r['id']:r for r in baseline[scope]['decisions']}
    routes=read('research/r253/routes.json')['rec' if scope=='dev' else 'dense'] if scope!='stability' else read('research/r256/routes.json')
    assert set(refs)=={r['id'] for r in rows} and len(rows)==120
    result={}
    for pool in ['direct','priority','all']:
        candidates=set(routes[pool]) if pool!='direct' else {r['key'] for r in refs.values()}
        chain=[]
        for r in rows:
            ref=refs[r['id']]
            assert ref['label']==r['gold']
            selected=ref['key'] in candidates
            chain.append(dict(r,final=r['vote'] if selected else 'missed',selected=selected))
        unknown=len(candidates)-sum(r['selected'] for r in chain)
        assert unknown>=0 and (scope!='dense' or not unknown)
        out=dict(unknown=unknown,queue=len(candidates))
        for kind in positive:
            v=tally(chain,'final',kind)
            v['hits']=sum(x['gold']==kind and x['selected'] for x in chain)
            v['pass']=v['tp']>0 and 100*v['tp']>=95*(v['tp']+v['fp']) and 100*v['tp']>=85*v['n']
            out[kind]=v
        result[pool]=out
    return result
def analyze():
    allrows=read(root/'decisions.json')
    baseline=read('research/r256/baseline.json')
    by={name:[r for r in allrows if r['series']==name] for name in sorted(set(r['series'] for r in allrows))}
    out={}
    for name,rows in by.items():
        tasks=['duplicate'] if name=='r255-dupe' else ['conflict'] if name=='r255-conflict' else positive
        errors=Counter(t for r in rows for t in r['errors'])
        summary=dict(n=len(rows),errors=dict(errors),barriers=counts(rows,'barrier'),
                     classes={k:{f:tally(rows,f,k) for f in ('original','vote','claim') if f in rows[0]} for k in tasks})
        if name in ['glm-dev','glm-stability','glm-dense','current-dense','current-stability','r255-current']:
            summary['retrieval']=paired(name,rows,baseline)
        if rows[0]['task']=='joint':
            # Never score an unsupported response as an accepted classification.
            for k in tasks:
                values=summary['classes'][k]
                for keys in (['names'],['quotes'],['names','quotes']):
                    remaining=[r for r in rows if r.get('claim')==k and 'only' in r and set(r['only'])<=set(keys)]
                    values['ceiling-'+ '-'.join(keys)]=dict(correct=sum(r['gold']==k for r in remaining),
                        wrong=sum(r['gold']!=k for r in remaining))
                assert sum(r.get('only')==[] and r['claim']==k for r in rows)==values['vote']['tp']+values['vote']['fp']
        out[name]=summary
    split=read('research/r255/rec-score.json')
    for name in ['split','confirm']:
        lookup={k:{r['id']:r['vote'] for r in by['r255-'+k]} for k in ('dupe','conflict','joint')}
        losses=[]
        decisions=[]
        for item in split[name]['decisions']:
            k=item['id']
            d,c,j=[lookup[s][k] for s in ('dupe','conflict','joint')]
            if name=='split':
                final='invalid' if 'invalid' in [d,c] or (d in positive and c in positive) else (d if d in positive else c)
                first=d if item['label']=='duplicate' else c
            else:
                first=final=j
                if j in positive:
                    other=d if j=='duplicate' else c
                    if other!=j:final='invalid' if other=='invalid' else 'related'
            assert final==item['vote']
            if first==item['label'] and first in positive and final!=first:losses.append(k)
            decisions.append(dict(vote=final,gold=item['label']))
        out['r255-'+name]=dict(n=120,lost=losses,classes={k:dict(vote=tally(decisions,'vote',k)) for k in positive})
    # Explicitly disallow admission based on any counterfactual or specialist union.
    for model,names in [('GLM',['glm-dev','glm-stability','glm-dense']),
                        ('current',['r255-current','current-stability','current-dense'])]:
        passing=all(v[k]['pass'] for name in names for v in out[name]['retrieval'].values() for k in positive)
        assert not passing,model
    return dict(individual=len(allrows),cohorts=out,newContractObserved=0,admit=False)
if __name__=='__main__':
    data=analyze()
    path=root/'summary.json'
    if sys.argv[1:]==['save']:save(path,data)
    else:assert read(path)==data
    for name,cohort in data['cohorts'].items():
        print(name,cohort['n'],[(v['vote']['tp'],v['vote']['fp'],v['vote']['n']) for v in cohort['classes'].values()])
