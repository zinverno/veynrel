"""Only prepare anonymized development requests. No credentials or dispatch."""
import json,os,hashlib
from pathlib import Path
base=Path(os.environ['BASE'])
root=Path('research/r252')
def write(name,data):
    contents=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
    with (base/'secure'/(name+'.json')).open('xb') as f:f.write(contents)
    return dict(n=len(data),sha=hashlib.sha256(contents).hexdigest())
def route(tag):return dict(only=[tag],order=[tag],allow_fallbacks=False)
data=json.loads((base/'dev-chunks.json').read_bytes())['body']
rank=json.loads((base/'dev-mini-ranks.json').read_bytes())['body']['rrf10x0.5']
docs={f['p']:f['t'] for f in data['fragments']}
qs=data['queries']
assert len(qs)==32 and len(docs)==len(data['fragments'])==72
texts=list(dict.fromkeys([*docs.values(),*(q['query'] for q in qs)]))
assert all(0<len(t.encode())<=2800 for t in texts)
emb=[dict(input=texts[i:i+8],model='qwen/qwen3-embedding-8b',provider=route('deepinfra')) for i in range(0,len(texts),8)]
rr=[]
for q,r in zip(qs,rank,strict=True):
    assert r['id']==q['id'] and len(r['paths'])>=10
    rr.append(dict(model='cohere/rerank-5-fast',query=q['query'],documents=[docs[p] for p in r['paths'][:10]],top_n=10,provider=route('cohere')))
with (root/'cloud-dev.json').open('x') as out:json.dump(dict(emb=write('emb',emb),rerank=write('rerank',rr)),out,indent=2)
