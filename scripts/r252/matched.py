"""Install the same candidate in an isolated desktop with a read-only replay of locally computed BGE-M3 vectors."""
from pathlib import Path
import sys,os,subprocess,struct,json,threading,ast
from http.server import BaseHTTPRequestHandler,HTTPServer
if len(sys.argv)==1:
    base=Path(os.environ['BASE'])
    sys.exit(subprocess.call(['research/benchmark-lab/offline','--ro-bind',str(base/'ret-bge.bin'),'/vectors','--ro-bind',str(base/'dimension.bin'),'/probe',
        '--ro-bind',str(base/'ret-bge.json'),'/texts','python3','-B','scripts/r252/matched.py','candidate','RET']))
assert sys.argv[1:]==['candidate','RET'] and len(Path('/proc/net/route').read_text().splitlines())==1
texts=json.loads(Path('/texts').read_bytes())['texts']
vs=Path('/vectors').read_bytes()
assert len(vs)==len(texts)*4096
vectors={x:struct.unpack_from('<1024f',vs,i*4096) for i,x in enumerate(texts)}
vectors['Vault Audit AI embedding test']=struct.unpack('<1024f',Path('/probe').read_bytes())
class Local(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_POST(self):
        if self.path!='/v1/embeddings' or self.headers.get('Authorization'):return self.send_error(403)
        body=json.loads(self.rfile.read(int(self.headers['content-length'])))
        if body['model']!='bge-m3':return self.send_error(400)
        rows=[]
        for i,t in enumerate(body['input']):
            if t not in vectors:
                with open('/tmp/miss','a') as f:print(repr(t)[:190],file=f)
                return self.send_error(400)
            rows.append(dict(object='embedding',index=i,embedding=vectors[t]))
        data=json.dumps(dict(object='list',model='bge-m3',data=rows)).encode()
        self.send_response(200)
        self.send_header('Content-type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
src=Path('scripts/r25c/ret-native.py').read_text()
exec(src[src.index('server=HTTPServer'):].replace('paraphrase-multilingual-MiniLM-L12-v2','bge-m3').replace('r25c/ret-native.mjs','r252/matched.mjs'))
