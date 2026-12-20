"""Blind synthetic development review only. Keys are independent random permutations."""
import sys,json,hashlib,os
from pathlib import Path
from collections import Counter
root=Path('research/r253')
raw=json.loads((root/'generation-outputs.json').read_bytes())
cases={r['id']:r for r in json.loads((root/'panel/generation.json').read_bytes())}
assert len(cases)==8 and len(raw)==32
dest=root/'grades.json'
if sys.argv[1:] == ['join']:
    b=Path(os.environ['BASE'])/'ratings'
    keys=json.loads((b/'map.json').read_bytes())
    joined=[]
    for arm,expected in [('one','825d073933e32732c447b98a352b69545c77d0aba6e60619ac83e05c4367bce5'),('two','58e2876c4bd323402549283f2fae65684949d8ea949fa576bc8de556ba568927')]:
        src={x['key']:x for x in json.load(open(b/arm/'input.json'))}
        g=(b/arm/'grades.json').read_bytes()
        assert hashlib.sha256(g).hexdigest()==expected
        grades={}
        for row in json.loads(g):
            k=row.pop('key');i=keys[k]
            assert raw[i]['cards']==src[k]['cards'] and cases[raw[i]['id']]['text']==src[k]['text']
            assert i not in grades
            grades[i]=row
        joined.append([grades[i] for i in range(len(raw))])
    with dest.open('x') as out:json.dump(joined,out,separators=(',',':'))
a,b=json.loads(dest.read_bytes())
def good(x):return all(x[k] for k in ['accurate','atomic','clear','conditions']) and not x['duplicate']
def summarize(arm):
    stats=[Counter(),Counter()]
    diff=Counter()
    for data,u,v in zip(raw,a,b,strict=True):
        if data['arm']!=arm:continue
        n=len(cases[data['id']]['units'])
        for score,r in zip(stats,[u,v]):
            assert len(r['cards'])==len(data['cards'])
            ok=any(good(x) for x in r['cards'])
            score.update(sources=1,sufficient=int(n>0),useful=int(ok and n>0),insufficient=int(not n),abstain=int(not n and r['abstain'] and data['state']=='empty'),units=n)
            covered=set()
            for c in r['cards']:
                assert set(c['units'])<=set(range(n))
                assert all(isinstance(c[k],bool) for k in ('accurate','clear','conditions','atomic','duplicate'))
                score.update(cards=1,usable=int(good(c)),**{k:int(v) for k,v in c.items() if k!='units'})
                if good(c):covered.update(c['units'])
            score.update(covered=len(covered))
        for x,y in zip(u['cards'],v['cards']):
            diff.update(usable=int(good(x)!=good(y)),**{k:int(x[k]!=y[k]) for k in x})
    return dict(ratings=stats,disagreements=diff)
result={arm:summarize(arm) for arm in sorted(set(r['arm'] for r in raw))}
for k,r in result.items():
 print(k,[(x['usable'],x['cards'],x['useful'],x['sufficient'],x['covered'],x['units'],x['abstain'],x['insufficient']) for x in r['ratings']],r['disagreements']['usable'])
if __name__=='__main__' and sys.argv[1:]==['join']:
    with (root/'gen-score.json').open('x') as out:json.dump(result,out,indent=2)
