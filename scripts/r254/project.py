"""Only the sealed synthetic projections are exposed to the native harnesses."""
from pathlib import Path
import hashlib,os,json,random,sys,shutil
base=Path(os.environ['BASE'])
seals={'rec':'2905ac08ca45e841aacf6606ff6ad941ad49f43fe35c06e54fddd7eb8a2d771a','ret':'ee89582801b9b4a1a46511d1cdf08ec1d016c7d18a9069913c1d561133404286'}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_bytes())
def write(p,x):
    p.parent.mkdir(parents=True,exist_ok=True)
    with p.open('x') as out:out.write(x)
def check(path):
    for group,digest in seals.items():
        p=path/group/'seal.json'
        assert sha(p)==digest
        for k,v in read(p)['files'].items():assert Path(k).name==k and sha(p.parent/k)==v,k
def project(group):
    hold=base/'blind'/group
    data=lambda name:read(hold/(name+'.json'))
    inputs=base/'inputs'
    if group=='rec':
        for name in ('rec',):
            cards=data(name+'-cards')
            pairs=data(name+'-pairs')
            ids={c['id'] for c in cards}
            assert len(ids)==len(cards)==240
            assert all(set(c)=={'id','note','question','answer'} and all(type(v)==str and v.strip() for v in c.values()) for c in cards)
            assert len(pairs)==len({p['id'] for p in pairs})==120
            assert len({tuple(sorted([p['leftId'],p['rightId']])) for p in pairs})==120
            assert {p[k] for p in pairs for k in ['leftId','rightId']}==ids
            for k in ('-cards','-pairs'):write(inputs/(name+k+'.json'),(hold/(name+k+'.json')).read_text())
        return
    docs=data('ret-docs')
    queries=data('ret-queries')
    paths=sorted(d['path'] for d in docs)
    assert len(set(paths))==len(docs)==192 and len(queries)==144
    ret=base/'assets/RET'
    for d in docs:
        p=Path(d['path'])
        assert p.name==d['path'] and p.suffix=='.md' and not p.name.startswith('.')
        write(ret/'vault'/p,d['text'])
    rng=random.Random(254)
    mandatory={g['id']:list(g['grades']) for g in data('ret-gold')}
    cases=[]
    for q in queries:
        pool=sorted(mandatory[q['id']])
        pool+=rng.sample([p for p in paths if p not in pool],12-len(pool))
        rng.shuffle(pool)
        cases.append(dict(**q,pool=[p[:-3] for p in pool]))
    write(ret/'cases.jsonl',''.join(json.dumps(q,ensure_ascii=False)+'\n' for q in cases))
    for k in ['ret-docs.json','ret-queries.json']:write(inputs/k,(hold/k).read_text())
if __name__=='__main__':
    check(base/'blind')
    for group in sys.argv[1:]:project(group)
    print('Integrity verified',len(seals))
