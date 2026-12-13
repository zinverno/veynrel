import os,json,struct
from pathlib import Path
from metrics import evaluate
base=Path(os.environ['BASE'])
sec=base/'secure'
def read(p):return json.loads(p.read_bytes())
def rows(k):
    queue=read(sec/(k+'.json'))
    ledger=list(map(json.loads,(sec/(k+'.ndjson')).read_text().splitlines()))
    assert ledger[-1]['event']=='closed' and len([e for e in ledger if e['event']=='settled'])==len(queue)
    for i,job in enumerate(queue,1):
        yield job,read(sec/f'{k}-{i}.out')
texts=[]
with (base/'dev-qwen.bin').open('xb') as f:
    for job,r in rows('emb'):
        for row in sorted(r['data'],key=lambda x:x['index']):
            v=row['embedding']
            assert len(v)==4096
            f.write(struct.pack('<4096f',*v))
            texts.append(job['input'][row['index']])
assert len(set(texts))==104
(base/'dev-qwen.json').write_text(json.dumps(dict(texts=texts)))
before=read(base/'dev-mini-ranks.json')['body']['rrf10x0.5']
cases=read(base/'dev-chunks.json')['body']
docs={x['p']:x['t'] for x in cases['fragments']}
after=[]
for (job,r),row,q in zip(rows('rerank'),before,cases['queries'],strict=True):
    assert job['query']==q['query'] and job['documents']==[docs[p] for p in row['paths'][:10]]
    scores=sorted(r['results'],key=lambda x:-x['relevance_score'])
    assert all(0<=x['relevance_score']<=1 for x in scores)
    after.append(dict(id=row['id'],paths=[row['paths'][v['index']] for v in scores],top=scores[0]['relevance_score']))
(base/'dev-cohere-ranks.json').write_text(json.dumps(dict(body=dict(cohere=after))))
