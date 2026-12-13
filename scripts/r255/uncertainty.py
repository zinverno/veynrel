"""Descriptive paired sensitivity. The acceptance rule is still the ratio of original medians."""
from pathlib import Path
import random,json,statistics,sys
root=Path('research/r255')
d=json.load(open(root/'delivery-performance.json'))
assert d['complete']
result={}
for n in [1000,5000,10000]:
    t={a:{x['trial']:x['readyMs'] for x in d['attempts'] if x['status']=='complete' and x['arm']==a and x['count']==n}
        for a in ['candidate','redesign','empty']}
    rng=random.Random(255);keys=sorted(t['candidate'])
    assert keys==sorted(t['empty'])==sorted(t['redesign']) and len(keys)==(18 if n==1000 else 6)
    def median(a,ix):return statistics.median(t[a][k]for k in ix)
    def ratio(ix):return median('candidate',ix)/median('redesign',ix)
    boot=sorted(ratio(rng.choices(keys,k=len(keys))) for i in range(20000))
    result[str(n)]=dict(n=len(keys),ratio=ratio(keys),low=boot[499],high=boot[19499],maxMs={k:max(v.values())for k,v in t.items()})
dst=root/'cold-sensitivity.json'
if sys.argv[1:]==['save']:
    with dst.open('x') as out:json.dump(result,out,indent=2)
else:assert result==json.loads(dst.read_bytes())
