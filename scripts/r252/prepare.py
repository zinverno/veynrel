"""Integrity + input projection. The only use of RET grades here is to form the fixed 12-document controls."""
import os,hashlib,json,random
from pathlib import Path
base=Path(os.environ['BASE'])
root=Path('research/r252')
hold=base/'independent'
pin=json.loads((root/'freeze.json').read_bytes())
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
assert sha(hold/'seal.json')==pin['seal'] and sha(Path('main.js'))==pin['build']
for f,h in pin['files'].items():assert sha(Path(f))==h
files=json.loads((hold/'seal.json').read_bytes())['files']
def read(name):
    f=hold/(name+'.json')
    assert sha(f)==files[f.name]
    return json.loads(f.read_bytes())
def write(p,data):
    with p.open('x') as out:json.dump(data,out,ensure_ascii=False,indent=2)
cards,pairs=map(read,['rec-cards','rec-pairs'])
byid={r['id']:dict(question=r['question'],answer=r['answer']) for r in cards}
assert len(byid)==len(cards)==240 and len(pairs)==120 and len({p['id'] for p in pairs})==120
assert set(byid)=={p[k] for p in pairs for k in ('leftId','rightId')}
collection=[dict(id=p['id'],left=byid[p['leftId']],right=byid[p['rightId']]) for p in pairs]
docs,qs=map(read,['ret-docs','ret-queries'])
assert len(docs)==48 and len(qs)==32 and all(set(q)=={'id','query'} for q in qs)
paths=sorted(d['path'] for d in docs)
assert len(set(paths))==48 and all(Path(p).name==p and p.endswith('.md') and not p.startswith('.') for p in paths)
def pools():
    rng=random.Random(252)
    mandatory={g['id']:list(g['grades']) for g in read('ret-gold')}
    for q in qs:
        names=sorted(mandatory[q['id']])
        names+=rng.sample([p for p in paths if p not in names],12-len(names))
        rng.shuffle(names)
        assert len(set(names))==12 and set(names)<=set(paths)
        yield dict(**q,pool=[p[:-3] for p in names])
cases=list(pools())
output=base/'inputs'
output.mkdir()
for name,data in [('rec',collection),('rec-cards',cards),('rec-pairs',pairs)]:write(output/(name+'.json'),data)
write(base/'ret.json',dict(docs=docs,qs=qs))
assets=base/'assets/RET'
(assets/'vault').mkdir(parents=True)
for d in docs:(assets/'vault'/d['path']).write_text(d['text'])
with (assets/'cases.jsonl').open('x') as f:
    for x in cases:print(json.dumps(x,ensure_ascii=False),file=f)
