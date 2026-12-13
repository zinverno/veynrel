"""Private CPU jobs against public weights with no outbound interface. Outputs stay in BASE."""
import sys,os,subprocess,json,time,urllib.request,hashlib,struct
from pathlib import Path
if len(sys.argv)==3:
    base=Path(os.environ['BASE'])
    engine,name=sys.argv[1:]
    assert engine in ['mini','bge'] and name in ('dev','ret','card','carddev')
    lines=json.loads((base/(name+'-chunks.json')).read_bytes())
    texts=list(dict.fromkeys(t for x in lines.values() for t in [*(d['t'] for d in x['fragments']),*(d['query'] for d in x['queries'])]))
    print(len(texts),flush=True)
    env=['research/benchmark-lab/offline']
    if engine=='bge':
        model=Path(os.environ['BGE_M3'])
        assert hashlib.file_digest(model.open('rb'),'sha256').hexdigest()=='daec91ffb5dd0c27411bd71f29932917c49cf529a641d0168496c3a501e3062c'
        env+=['--ro-bind',str(model),'/model.gguf','--ro-bind',os.environ['LLAMA'],'/llama','python3']
    else:
        venv=Path(os.environ['OLD'])/'bench-venv'
        py=(venv/'bin/python').readlink()
        m=Path(os.environ['LOCAL_MINILM'])
        assert m.name=='e8f8c211226b894fcb81acc59f3b34ba3efd5f42'
        env+=['--ro-bind',str(venv),'/venv','--ro-bind',str(py.parent.parent),str(py.parent.parent),'--ro-bind',str(m.parent.parent),'/encoder','/venv/bin/python']
    start=time.monotonic()
    out=subprocess.check_output(env+['-I','-B','scripts/r252/local.py',engine],input=json.dumps(texts).encode(),timeout=1000)
    where=Path(out.decode().splitlines()[0])
    path=where/'vectors.bin'
    assert path.stat().st_size==len(texts)*(384 if engine=='mini' else 1024)*4
    name=base/(name+'-'+engine)
    with name.with_suffix('.bin').open('xb') as f:f.write(path.read_bytes())
    with name.with_suffix('.json').open('x') as f:json.dump(dict(texts=texts,elapsed=time.monotonic()-start),f)
    sys.exit(0)
assert len(Path('/proc/net/route').read_text().splitlines())==1
texts=json.load(sys.stdin)
def start_bge():
    p=subprocess.Popen(['/llama/llama-server','-m','/model.gguf','--embedding','--pooling','cls','-t','4','-tb','4','-ngl','0','-c','8192','-b','4096','-ub','4096','--port','18347','--host','127.0.0.1'],env=dict(os.environ,LD_LIBRARY_PATH='/llama'),stdout=open('/tmp/llama.log','wb'),stderr=subprocess.STDOUT)
    for _ in range(300):
        assert p.poll() is None
        try:
            if urllib.request.urlopen('http://127.0.0.1:18347/health',timeout=2).status==200:return p
        except OSError:time.sleep(.1)
    raise RuntimeError()
with open('/tmp/vectors.bin','xb') as f:
    if sys.argv[1]=='bge':
        p=start_bge()
        try:
            for i in range(0,len(texts),4):
                batch=texts[i:i+4]
                body=json.dumps(dict(input=batch,model='bge-m3')).encode()
                data=json.load(urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:18347/v1/embeddings',data=body,headers={'Content-Type':'application/json'}),timeout=100))['data']
                assert len(data)==len(batch)
                for j,x in enumerate(data):
                    assert x['index']==j
                    f.write(struct.pack('<1024f',*x['embedding']))
        finally:p.terminate();p.wait(timeout=12)
    else:
        os.environ.update(HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
        import torch
        from transformers import AutoModel,AutoTokenizer
        torch.set_num_threads(3)
        m='/encoder/snapshots/e8f8c211226b894fcb81acc59f3b34ba3efd5f42'
        net=AutoModel.from_pretrained(m,local_files_only=True,use_safetensors=True).eval()
        tok=AutoTokenizer.from_pretrained(m,local_files_only=True)
        with torch.inference_mode():
            for i in range(0,len(texts),12):
                batch=tok(texts[i:i+12],padding=True,truncation=True,max_length=128,return_tensors='pt')
                h=net(**batch).last_hidden_state
                mask=batch['attention_mask'].unsqueeze(-1)
                f.write(torch.nn.functional.normalize((h*mask).sum(1)/mask.sum(1),dim=1).numpy().astype('<f4').tobytes())
