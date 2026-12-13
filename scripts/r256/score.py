"""Replay only reviewed pairs. All unrelated neighbours without labels stay unknown."""
import json,sys,runpy,statistics,math
from decimal import Decimal as D
from pilot import root,read,screen,decisions
from collections import Counter
lib=runpy.run_path('scripts/r253/score-rec.py')
positive=lib['positive']
def dataset(panel):
    name={'dev':'r253/panel/rec','dense':'r253/panel/dense','stability':'r252/panel/rec'}[panel]
    cards=read('../'+name+'-cards')
    ids=[c['id'] for c in cards]
    pairs=read('../'+name+'-pairs')
    gold={r['id']:r for r in read('../'+name+'-gold')}
    assert len(pairs)==len(gold)==120 and len(ids)==len(set(ids))
    routes=read('routes') if panel=='stability' else read('../r253/routes')['dense' if panel=='dense' else 'rec']
    key={r['id']:':'.join(map(str,sorted(ids.index(r[k]) for k in ('leftId','rightId')))) for r in pairs}
    assert set(gold)==set(key) and len(set(key.values()))==120
    if panel=='stability':
        for k,pos in key.items():gold[k]['topic']=cards[int(pos.split(':')[0])]['note']
    if panel=='dense':assert len(ids)*(len(ids)-1)//2==120
    return key,gold,routes
def score(panel,records,bills,subset=False):
    keys,gold,routes=dataset(panel)
    assert len(records)==len(bills)==len({r['id'] for r in records})==(24 if subset else 120)
    data=[]
    for r,b in zip(records,bills,strict=True):
        i=r['id']
        data.append(dict(**r,key=keys[i],label=gold[i]['label'],topic=gold[i]['topic'],ms=b['ms'],cost=b['exposure']))
    def measure(candidates):
        rows=[dict(r,chain=r['vote'] if r['key'] in candidates else 'missed') for r in data]
        sent=[r for r in rows if r['chain']!='missed']
        delays=sorted(r['ms'] for r in sent if r['ms'] is not None)
        m=lib['quality'](rows,lambda r:r['chain'])
        m.update(known=len(sent),unknown=len(candidates)-len(sent),price=str(sum(D(r['cost']) for r in sent)),
            reasons=dict(Counter(r['reason'] for r in sent)),calls=len(sent),medianMs=statistics.median(delays),
            p95Ms=delays[math.ceil(.95*len(delays))-1],timed=len(delays),
            rejected=sum(r['vote']=='invalid' for r in sent))
        for c in positive:
            m[c]['retrieved']=lib['interval'](sum(r['label']==c for r in sent),sum(r['label']==c for r in rows))
            if not subset:m[c]['topic95']={k:lib['clustered'](rows,c,f) for k,f in [('precision','chain'),('recall','label')]}
        assert m['unknown']>=0
        if panel=='dense':assert not m['unknown']
        return m
    scopes={'direct':{x['key'] for x in data}}
    if not subset:scopes.update({k:set(routes[k]) for k in ['all','priority']})
    res={k:measure(v) for k,v in scopes.items()}
    if not subset:res['pass']=all(res[k][c]['passed'] for k in scopes for c in positive)
    res['decisions']=data
    return res
def bills(stage,phase):
    ledger=read(stage+'ledger')['rows']
    rows=[r for r in ledger if r['phase']==phase]
    assert [r['slot'] for r in rows]==list(range(1,len(rows)+1))
    return rows
def raw(panel,phases,subset=False):
    return score(panel,[x for k in phases for x in decisions(k)],[r for k in phases for r in bills('',k)],subset)
def archive(panel):
    rows=read('diagnosis')['rows']['current']['list'] if panel=='dev' else decisions(panel)
    return score(panel,rows,bills('../r252/' if panel=='stability' else '../r253/','dense' if panel=='dense' else 'audit'))
def display(name,result):
    for k in ['direct','priority','all']:
        if k not in result:continue
        row=result[k]
        print(name,k,[(row[c]['precision']['k'],row[c]['precision']['n'],row[c]['recall']['n'],row[c]['retrieved']['k']) for c in positive],
             row['rejected'],row['unknown'],row['medianMs'],row['p95Ms'],row['price'])
if __name__=='__main__':
    data={}
    for panel in ['dev','stability','dense']:
        data[panel]=archive(panel)
        display(panel,data[panel])
    dest=root/'baseline.json'
    if sys.argv[1:]==['save']:
        with dest.open('x') as out:json.dump(data,out,indent=2)
    else:assert read('baseline')==data
