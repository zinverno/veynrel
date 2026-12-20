"""Use the matched client and pinned local assets in a disposable, loopback-only namespace."""
from pathlib import Path
import ast,base64,hashlib,json,os,ssl,subprocess,sys,threading,shutil,tempfile
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer

if len(sys.argv)==2:
    assert sys.argv[1] in ('smart-lookup','smart-connections')
    sys.exit(subprocess.call(['research/benchmark-lab/offline','python3','-B','scripts/r25c/lookup.py',sys.argv[1],'RET']))
assert sys.argv[2]=='RET' and len(Path('/proc/net/route').read_text().splitlines())==1
assets=Path('delivery/benchmark/controls/auxiliary')
files={}
for i,line in enumerate((assets/'smart-assets-sha256.jsonl').read_text().splitlines()):
    item=json.loads(line)
    f=Path('/assets/mirror')/str(i)
    assert hashlib.sha256(f.read_bytes()).hexdigest()==item['sha256']
    files[item['requested']]=f
class Mirror(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_GET(self):
        key='https://'+self.headers.get('Host','').split(':')[0]+self.path
        if key not in files:return self.send_error(404)
        f=files[key]
        kind='application/wasm' if key.endswith('.wasm') else 'application/javascript' if 'jsdelivr.net/' in key else 'application/json' if key.endswith('.json') else 'application/octet-stream'
        self.send_response(200)
        for k,v in [('Content-Type',kind),('Content-Length',str(f.stat().st_size)),('Access-Control-Allow-Origin','*'),('Cross-Origin-Resource-Policy','cross-origin')]:
            self.send_header(k,v)
        self.end_headers()
        if self.command=='GET':
            with f.open('rb') as stream:shutil.copyfileobj(stream,self.wfile)
    do_HEAD=do_GET
# One ephemeral SPKI, restricted to this launcher. No external interface or trust-store change.
server=ThreadingHTTPServer(('127.0.0.1',18443),Mirror)
with tempfile.TemporaryDirectory(dir='/tmp') as tmp:
    key,cert=tmp+'/key',tmp+'/cert'
    subprocess.run(['openssl','req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes',
                    '-keyout',key,'-out',cert,'-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:cdn.jsdelivr.net,DNS:huggingface.co'],
                    check=True,stderr=subprocess.DEVNULL)
    pub=subprocess.check_output(['openssl','pkey','-in',key,'-pubout','-outform','der'])
    spki=base64.b64encode(hashlib.sha256(pub).digest()).decode()
    tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert,key)
server.socket=tls.wrap_socket(server.socket,server_side=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
session=Path('scripts/native/session.mjs').read_text()
flags=['--host-resolver-rules=MAP cdn.jsdelivr.net 127.0.0.1:18443, MAP huggingface.co 127.0.0.1:18443','--ignore-certificate-errors-spki-list='+spki]
hook="'--ozone-platform=x11'"
assert session.count(hook)==1
Path('/tmp/session.mjs').write_text(session.replace(hook,hook+',...'+json.dumps(flags)))
driver=next(n.value.value for n in ast.parse(Path('scripts/r25c/compare.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='driver')
extra="""
replace('/work/scripts/native/session.mjs','/tmp/session.mjs')
replace('source?.hashes??registry', "name==='smart-lookup'?JSON.parse(fs.readFileSync('/work/delivery/benchmark/controls/auxiliary/smart-lookup.json')).hashes:source?.hashes??registry")
replace('const start = Date.now();', '''fs.mkdirSync(vault+'/.smart-env');
json(vault+'/.smart-env/smart_env.json',{smart_sources:{min_chars:1},smart_blocks:{min_chars:1}});
const start = Date.now();''')
replace('await task.other(ctx);',"await (await import('/work/scripts/r25c/lookup.mjs')).run(ctx);")
"""
hook="with Path('/tmp/r25c-free.mjs')"
assert driver.count(hook)==1
exec(driver.replace(hook,extra+hook))
