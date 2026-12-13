"""Loopback CPU BGE-M3. Cache exact, previously encoded inputs in this process only."""
import os,subprocess,sys,json,time,urllib.request,threading,ast,hashlib
from pathlib import Path
from http.server import BaseHTTPRequestHandler,HTTPServer
if sys.argv[1:] in ([],['dev']):
    base=Path(os.environ['BASE'])
    model=Path(os.environ['BGE_M3'])
    assert hashlib.file_digest(model.open('rb'),'sha256').hexdigest()=='daec91ffb5dd0c27411bd71f29932917c49cf529a641d0168496c3a501e3062c'
    assert all(hashlib.sha256((base/'frozen'/name).read_bytes()).hexdigest()==digest for digest,name in [s.split() for s in Path('research/r254/discover-runtime.sha256').read_text().splitlines()])
    extra=['--ro-bind',str(base/'frozen/main.js'),'/work/main.js']+(['--ro-bind',str(base/'dev/RET'),'/assets/RET'] if sys.argv[1:] else [])
    sys.exit(subprocess.call(['research/benchmark-lab/offline',*extra,'--ro-bind',str(model),'/model.gguf','--ro-bind',os.environ['LLAMA'],'/llama','python3','-B',__file__ if not Path(__file__).is_absolute() else 'scripts/r254/bge.py','candidate','RET']))
assert sys.argv[1:]==['candidate','RET'] and len(Path('/proc/net/route').read_text().splitlines())==1
src=Path('scripts/r252/local.py').read_text()
exec(src[src.index('def start_bge'):src.index("with open('/tmp/vectors.bin'")])
proc=start_bge()
cache={}
class Local(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_POST(self):
        if self.path!='/v1/embeddings' or self.headers.get('Authorization'):return self.send_error(403)
        body=json.loads(self.rfile.read(int(self.headers['content-length'])))
        if body['model']!='bge-m3':return self.send_error(400)
        texts=body['input']
        t=time.monotonic()
        missing=list(dict.fromkeys(x for x in texts if x not in cache))
        for i in range(0,len(missing),4):
            batch=missing[i:i+4]
            req=urllib.request.Request('http://127.0.0.1:18347/v1/embeddings',data=json.dumps(dict(input=batch,model='bge-m3')).encode(),headers={'Content-Type':'application/json'})
            data=json.load(urllib.request.urlopen(req,timeout=100))['data']
            assert len(data)==len(batch)
            for j,r in enumerate(data):
                assert r['index']==j and len(r['embedding'])==1024
                cache[batch[j]]=r['embedding']
        rows=[dict(object='embedding',index=i,embedding=cache[x]) for i,x in enumerate(texts)]
        data=json.dumps(dict(object='list',model='bge-m3',data=rows)).encode()
        with open('/tmp/batches.ndjson','a') as f:print(json.dumps([len(texts),len(missing),round(1000*(time.monotonic()-t))]),file=f)
        self.send_response(200)
        self.send_header('Content-type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
src=Path('scripts/r25c/ret-native.py').read_text()
try:exec(src[src.index('server=HTTPServer'):].replace('paraphrase-multilingual-MiniLM-L12-v2','bge-m3').replace('r25c/ret-native.mjs','r254/bge.mjs').replace('exec(driver.replace(hook,extra+hook))','exec(driver.replace(hook,extra+hook).replace(",200))",",3000))"))'))
finally:proc.terminate();proc.wait(timeout=12)
