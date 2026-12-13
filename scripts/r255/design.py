"""Plan before collecting outcomes. No calls, no reads from hidden test sets."""
import json,statistics,math,random
from pathlib import Path
from statistics import NormalDist
root=Path('research/r255')
z=NormalDist().inv_cdf(.975)+NormalDist().inv_cdf(.8)
old=json.loads(Path('research/r254/org-score.json').read_bytes())
prior=old['linked']['paired']
q=(prior['wins']+prior['losses'])/20
effect=.13
n=math.ceil(z*z*(q-effect**2)/(effect+.02)**2)
assert n==82 and math.ceil(n*1.15)<=96
vals=[]
for lab in ('r253','r254'):
    d=json.loads(Path('research',lab,'delivery-performance.json').read_bytes())
    r={(x['trial'],x['arm']):x['readyMs'] for x in d['attempts'] if x['count']==1000 and x['status']=='complete'}
    vals.extend(math.log(r[i,'candidate']/r[i,'redesign']) for i in range(5))
sd=statistics.stdev(vals)
runs=math.ceil(math.pi/2*(z*sd/math.log(1.2))**2)
assert runs==18
# Every six blocks at one size contain every permutation, randomized beforehand.
import itertools
rng=random.Random(255)
order=list(itertools.permutations(('empty','redesign','candidate')))
blocks=[]
for size,count in ((1000,18),(5000,6),(10000,6)):
    for i in range(0,count,6):
        rng.shuffle(order)
        blocks.extend((size,i+j,arms) for j,arms in enumerate(order))
rng.shuffle(blocks)
cases=[(n,i,k) for n,i,arms in blocks for k in arms]
assert len(cases)==len(set(cases))==90
data=dict(org=dict(q=q,effect=effect,margin=-.02,minimum=n,designEffect=1.15,assigned=96),cold=dict(sd=sd,required=runs,seed=255,cases=cases))
path=root/'design.json'
if path.exists():assert json.loads(path.read_bytes())==json.loads(json.dumps(data))
else:
    with path.open('x') as out:json.dump(data,out,indent=2)
print(n,sd,runs,len(cases))
