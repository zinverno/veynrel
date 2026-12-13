"""Only the sealed synthetic projections are exposed to the native harnesses."""
from pathlib import Path
import hashlib,os,json,random,sys,shutil
base=Path(os.environ['BASE'])
lab=Path('research/r253')
seals={'ret':'e9508159b73c3c3f7ddad52c1faaf8e64787e13f023cc72e922312eb3882a133','rec':'a9fef7f3a85d3e4ed7338770f4ba94045c052730e98208ce25fb348bf969b488','org':'d892e873fb23cf3ac825d47d3aa4e53bf87b0fd8996a35479ed748442ac51226'}
reviews={'org/check-ret':'ffd5f16994bdce24be788987adcf87765a2b0a2232b072004ea76efeb44a2961','org/check-rec':'05cbf6ed3eaba91e402ea780b5a0df9e32788ff26f2b375f7a50bb1e1bfc5f3b','org/check-dense':'eb7322c542da654592c33f6216cd167f09188e13ff6d08ab95eb9fa4d865fff9','rec/check-org':'a0315a2422f10f232f0fa67d1c264d9e5c16b7848ec23d60ee799637036c50f9','rec/check-hlt':'e261087bcc7bf7d447c2f7f57d0300ec83e2f1218f3253037169f26f29f38d8b'}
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
    for name,digest in reviews.items():assert sha(path/(name+'.json'))==digest
def project(group):
    hold=base/'blind'/group
    data=lambda name:read(hold/(name+'.json'))
    inputs=base/'inputs'
    if group=='rec':
        for name in ('rec','dense'):
            cards=data(name+'-cards')
            pairs=data(name+'-pairs')
            ids={c['id'] for c in cards}
            assert len(ids)==len(cards)==(240 if name=='rec' else 16)
            assert all(set(c)=={'id','note','question','answer'} and all(type(v)==str and v.strip() for v in c.values()) for c in cards)
            assert len(pairs)==len({p['id'] for p in pairs})==120
            assert len({tuple(sorted([p['leftId'],p['rightId']])) for p in pairs})==120
            assert {p[k] for p in pairs for k in ['leftId','rightId']}==ids
            for k in ('-cards','-pairs'):write(inputs/(name+k+'.json'),(hold/(name+k+'.json')).read_text())
        return
    if group=='org':
        for name in ('org','hlt','generation'):
            rows=data(name)
            if name=='generation':
                assert len(rows)==8
                write(inputs/'generation.json',json.dumps([dict(id=r['id'],text=r['text']) for r in rows],ensure_ascii=False))
                continue
            root=base/'assets'/name.upper()
            for item in rows:
                p=Path(item['path'])
                assert p.suffix=='.md' and not p.is_absolute() and '..' not in p.parts
                write(root/'vault'/p,item['text'])
                if name=='org':write(root/'vault'/'Links'/(p.stem+'.md'),'[['+str(p.with_suffix(''))+'|source]]\n')
            if name=='org':
                for f in ['Music','Botany','Design','Transport']:write(root/'vault'/f/'Index.md','# '+f+'\n')
                write(root/'cases.jsonl',''.join(json.dumps(dict(id=r['id'],path=r['path']))+'\n' for r in rows))
        return
    docs=data('ret-docs')
    queries=data('ret-queries')
    paths=sorted(d['path'] for d in docs)
    assert len(set(paths))==len(docs)==60 and len(queries)==48
    ret=base/'assets/RET'
    for d in docs:
        p=Path(d['path'])
        assert p.name==d['path'] and p.suffix=='.md' and not p.name.startswith('.')
        write(ret/'vault'/p,d['text'])
    rng=random.Random(253)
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
    print('Integrity verified',len(seals),len(reviews))
