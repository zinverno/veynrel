"""Build only. Natural titles and bodies from the disclosed synthetic corpus."""
import json,os,hashlib
from pathlib import Path
from decimal import Decimal as D
base=Path(os.environ['BASE'])
def read(p):return json.loads((base/(p+'.json')).read_bytes())
def route(name):return dict(only=[name],order=[name],allow_fallbacks=False)
def save(phase,requests,price):
    bodies=[json.dumps(r,ensure_ascii=False,separators=(',',':')).encode() for r in requests]
    upper=sum((len(b)+512)*D(price)*D('1.25') for b in bodies)
    assert len(set(bodies))==len(bodies) and upper<2 and max(map(len,bodies))<29488
    data=b'['+b','.join(bodies)+b']'
    with (base/'secure'/(phase+'.json')).open('xb') as f:f.write(data)
    return dict(n=len(requests),upper=str(upper),sha=hashlib.sha256(data).hexdigest())
group=read('dev-chunks')['product']
texts=list(dict.fromkeys([f['t'] for f in group['fragments']]+[q['query'] for q in group['queries']]))
emb=[dict(input=texts[i:i+8],model='qwen/qwen3-embedding-8b',provider=route('deepinfra')) for i in range(0,len(texts),8)]
rr=[dict(model='cohere/rerank-5-fast',query=q['query'],documents=q['documents'],top_n=10,provider=route('cohere')) for q in read('rerank-input')]
assert len(rr)==32
data={'emb':save('emb',emb,'.0000010763181'),'rerank':save('rerank',rr,'.0000021526362')}
with Path('research/r253/cloud-plan.json').open('x') as out:json.dump(data,out,indent=2)
print(data)
