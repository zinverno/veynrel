"""One development-only run of the pair prompt against an isolated loopback model."""
from pathlib import Path
import json, subprocess, sys, time, urllib.request, collections
from hashlib import sha256

model = '/lab/qwen.gguf'
assert sha256(Path('/lab/server.tar.gz').read_bytes()).hexdigest() == '9dfd06783e12d2d03db426fa77497f380acea847b8b3ce1c24b9d6b11b401e9b'
with open(model,'rb') as f:
    import hashlib
    digest=hashlib.file_digest(f,'sha256').hexdigest()
    assert digest == 'b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897'
rows=Path('research/r23/dev.tsv').read_text().splitlines()
assert len(rows)==40
system=Path('recall/pairs.ts').read_text().split('export const pairInstruction = "')[1].split('";')[0]
host='http://127.0.0.1:8987'
proc=subprocess.Popen(['/lab/server/llama-b13171/llama-server','-m',model,'--port','8987','-c','1024','-np','1','-t','4','--no-webui','--no-warmup','--host','127.0.0.1'])
try:
    for _ in range(120):
        if proc.poll() is not None: raise RuntimeError('Model exited')
        try:
            if urllib.request.urlopen(host+'/health',timeout=1).status==200: break
        except OSError: time.sleep(.5)
    results=[]
    for row in rows:
        gold,q,a,r,b=row.split('\t')
        user=json.dumps([dict(question=q,answers=[a]),dict(question=r,answers=[b])],ensure_ascii=False,separators=(',',':'))
        params=dict(messages=[dict(role='system',content=system),dict(role='user',content=user)],model='qwen3',seed=42,temperature=0,max_tokens=16,chat_template_kwargs=dict(enable_thinking=False))
        start=time.monotonic()
        req=urllib.request.Request(host+'/v1/chat/completions',json.dumps(params).encode(),{'Content-Type':'application/json'})
        result=json.load(urllib.request.urlopen(req,timeout=60))['choices'][0]
        vote=result['message']['content'].strip() if result['finish_reason']=='stop' else ''
        results.append(dict(gold=gold,prediction=dict(D='duplicate',C='conflict',R='related',U='unrelated').get(vote,'invalid'),seconds=round(time.monotonic()-start,3)))
    print(json.dumps(dict(modelSHA256=digest,system=system,results=results),indent=2))
finally:
    proc.terminate()
    proc.wait(timeout=30)
