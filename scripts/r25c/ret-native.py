"""Drive the installed Veynrel controller with isolated CPU MiniLM on loopback."""
import ast,sys,os,json,subprocess,threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler,HTTPServer
if len(sys.argv)==1:
    venv=Path(os.environ['OLD'])/'bench-venv'
    py=(venv/'bin/python').readlink()
    model=Path(os.environ['LOCAL_MINILM'])
    assert model.name=='e8f8c211226b894fcb81acc59f3b34ba3efd5f42'
    # The offline wrapper appends arguments to bwrap, before the first executable.
    sys.exit(subprocess.call(['research/benchmark-lab/offline','--ro-bind',str(venv),'/venv',
        '--ro-bind',str(py.parent.parent),str(py.parent.parent),'--ro-bind',str(model.parent.parent),'/encoder',
        '--setenv','TMPDIR','/tmp','--setenv','HF_HUB_OFFLINE','1','--setenv','TRANSFORMERS_OFFLINE','1',
        '/venv/bin/python','-B','scripts/r25c/ret-native.py','candidate','RET']))
assert sys.argv[1:]==['candidate','RET'] and len(Path('/proc/net/route').read_text().splitlines())==1
os.environ['TOKENIZERS_PARALLELISM']='false'
import torch
from transformers import AutoModel,AutoTokenizer
torch.set_num_threads(2)
torch.set_num_interop_threads(1)
src=Path('/encoder/snapshots/e8f8c211226b894fcb81acc59f3b34ba3efd5f42')
name='paraphrase-multilingual-MiniLM-L12-v2'
tokenizer=AutoTokenizer.from_pretrained(src,local_files_only=True,trust_remote_code=False)
encoder=AutoModel.from_pretrained(src,local_files_only=True,trust_remote_code=False,use_safetensors=True).eval()
class Local(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def do_POST(self):
        if self.path!='/v1/embeddings' or self.headers.get('Authorization'):return self.send_error(403)
        body=json.loads(self.rfile.read(int(self.headers['content-length'])))
        if body['model']!=name:return self.send_error(400)
        batch=tokenizer(body['input'],padding=True,truncation=False,return_tensors='pt')
        assert batch['input_ids'].shape[1]<=128
        with torch.inference_mode():
            hidden=encoder(**batch).last_hidden_state
            mask=batch['attention_mask'].unsqueeze(-1)
            vec=torch.nn.functional.normalize((hidden*mask).sum(1)/mask.sum(1),dim=1).tolist()
        data=json.dumps(dict(object='list',model=name,data=[dict(object='embedding',index=i,embedding=v) for i,v in enumerate(vec)])).encode()
        self.send_response(200)
        self.send_header('Content-type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
server=HTTPServer(('127.0.0.1',18348),Local)
threading.Thread(target=server.serve_forever,daemon=True).start()
driver=next(n.value.value for n in ast.parse(Path('scripts/r25c/compare.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='driver')
hook="with Path('/tmp/r25c-free.mjs')"
extra="""
replace('const start = Date.now();','''json(vault+'/.obsidian/plugins/ai-knowledge-hub/data.json',{language:"en",semanticAutoSyncSuspended:true,
 semantic:{enabled:true,embeddingProvider:"openai-compatible",embeddingBaseUrl:"http://127.0.0.1:18348/v1",embeddingModel:"paraphrase-multilingual-MiniLM-L12-v2",openAICompatibleApiKey:""},
 companion:{enabled:false},health:{profileChosen:true,onboardingCompleted:true}});
const start = Date.now();''')
replace('await task.other(ctx);',"await (await import('/work/scripts/r25c/ret-native.mjs')).run(ctx);")
"""
assert driver.count(hook)==1
exec(driver.replace(hook,extra+hook))
