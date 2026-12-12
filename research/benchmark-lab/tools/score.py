#!/usr/bin/env python3
"""Starter offline scorer. Human semantic labels and physical observations are inputs, not inferred."""
import argparse, json, math, collections
from pathlib import Path

def load(p): return [json.loads(s) for s in Path(p).read_text(encoding='utf-8').splitlines() if s.strip()]
def index(rows):
    d={}
    for row in rows:
        k=row['case_id']
        if k in d: raise ValueError('duplicate case_id: '+str(k))
        d[k]=row
    return d

def check(gold, obs):
    g=index(gold);o=index(obs)
    if set(o)-set(g): raise ValueError('unknown case IDs: '+str(set(o)-set(g)))
    return g,o

def ratio(n,d):return n/d if d else None

CRITERIA=['grounded','atomic','clear','conditions','useful','nonduplicate']
STATUSES={'valid','invalid','timeout','unknown','not_run','unsupported','refused','transport_error'}
def generation(gold,obs):
    g,o=check(gold,obs); cards=good=adequate=adequate_covered=negative=abstained=atoms=covered=technical=0;counts=collections.Counter(); cases=[]
    for k,target in g.items():
        r=o.get(k,{'status':'not_run','cards':[]}); status=r['status']
        if status not in STATUSES: raise ValueError(f'{k}: invalid status')
        cs=r.get('cards',[])
        if not isinstance(cs,list): raise ValueError(f'{k}: invalid cards list')
        counts[status]+=1;technical+=status=='valid';
        adequate+=bool(target['sufficient']);negative+=not target['sufficient'];
        expected={a['atom_id'] for a in target['atoms']}; atoms+=len(expected); seen=set();ng=0
        for card in cs:
            # Include all generated cards, including unusable ones, in denominator.
            if any(type(card.get(c)) is not bool for c in CRITERIA):raise ValueError(f'{k}: missing non-boolean reviewer labels')
            refs=set(card.get('atom_ids',[]))
            if refs-expected:raise ValueError(f'{k}: unknown gold atom ids')
            ok=status=='valid' and all(card[c] for c in CRITERIA) and target['sufficient']
            cards+=1;good+=ok;ng+=ok
            if ok:seen.update(refs)
        covered+=len(seen);adequate_covered+=bool(target['sufficient'] and ng)
        correct_abstention=(not target['sufficient'] and status=='valid' and r.get('explicit_no_card') is True and not cs)
        abstained+=correct_abstention
        cases.append({'case_id':k,'status':status,'cards':len(cs),'useful':ng,'covered_atoms':len(seen),'adequate_covered':bool(target['sufficient'] and ng),'correct_abstention':correct_abstention})
    return {'assigned':len(g),'statuses':dict(counts),'technical':technical,'technical_rate':ratio(technical,len(g)),'cards':cards,'useful_cards':good,'useful_rate':ratio(good,cards),'adequate_sources':adequate,'covered_sources':adequate_covered,'source_coverage':ratio(adequate_covered,adequate),'gold_atoms':atoms,'covered_atoms':covered,'atom_coverage':ratio(covered,atoms),'insufficient_sources':negative,'correct_abstentions':abstained,'abstention_rate':ratio(abstained,negative),'cases':cases}

LABELS=['duplicate','conflict','related','unrelated']
def pair_score(gold,obs):
    g,o=check(gold,obs); conf=collections.Counter(); correct=0
    for k,t in g.items():
        actual=t['label']; pred=o.get(k,{}).get('prediction','missing');
        if actual not in LABELS or pred not in LABELS+['uncertain','missing','invalid','unsupported']:raise ValueError('unexpected label')
        conf[actual,pred]+=1;correct+=actual==pred
    by={}
    for label in LABELS:
        tp=conf[label,label]; fp=sum(v for (a,p),v in conf.items() if p==label and a!=label);fn=sum(v for (a,p),v in conf.items() if a==label and p!=label)
        by[label]={'tp':tp,'fp':fp,'fn':fn,'precision':ratio(tp,tp+fp),'recall':ratio(tp,tp+fn),'f1':ratio(2*tp,2*tp+fp+fn)}
    return {'assigned':len(g),'correct':correct,'accuracy':ratio(correct,len(g)),'by_class':by,'confusion':[{'actual':a,'predicted':p,'n':v} for (a,p),v in sorted(conf.items())]}

def prediction_score(rows):
    # These must be held-out predictions of next grade, derived from past state only.
    d=index(rows);by=collections.defaultdict(list);bins=collections.defaultdict(list);clamps=0
    for r in d.values():
        p=r['probability'];y=r['target'];u=str(r['user_id'])
        if type(p) not in [float,int] or not math.isfinite(p) or not 0<=p<=1 or type(y) is not int or y not in [0,1]:raise ValueError('invalid probability/target')
        c=min(1-1e-12,max(1e-12,p));clamps+=c!=p
        loss=-(y*math.log(c)+(1-y)*math.log(1-c));b=(p-y)**2
        by[u].append((loss,b));bins[min(9,int(p*10))].append((p,y))
    allv=[v for vals in by.values() for v in vals];n=len(allv)
    return {'n':n,'users':len(by),'log_loss':ratio(sum(x for x,_ in allv),n),'brier':ratio(sum(y for _,y in allv),n),'macro_user_log_loss':ratio(sum(sum(x for x,_ in v)/len(v) for v in by.values()),len(by)),'clamped':clamps,'calibration':[{'bin':k,'n':len(v),'predicted':sum(p for p,y in v)/len(v),'observed':sum(y for p,y in v)/len(v)} for k,v in sorted(bins.items())]}

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('mode',choices=['generation','pairs','prediction']);p.add_argument('observations');p.add_argument('--gold');a=p.parse_args()
    if a.mode!='prediction' and not a.gold:p.error('--gold required')
    o=load(a.observations);out=prediction_score(o) if a.mode=='prediction' else (generation if a.mode=='generation' else pair_score)(load(a.gold),o);print(json.dumps(out,ensure_ascii=False,indent=2,allow_nan=False))
