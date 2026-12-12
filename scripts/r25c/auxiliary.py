"""Public release and local model downloads only, verified against existing pinned digests."""
import json,os,subprocess,hashlib
from pathlib import Path
src=Path('delivery/benchmark/controls/auxiliary')
root=Path(os.environ['BASE'])/'assets'
def fetch(target,url,digest):
    assert url.startswith(('https://github.com/','https://cdn.jsdelivr.net/','https://huggingface.co/'))
    target.parent.mkdir(exist_ok=True,parents=True)
    if not target.exists():
        temp=target.with_name(target.name+'.part')
        status=subprocess.run(['curl','-qfsSL','--max-time','180','--proto','=https',url,'-o',str(temp)])
        if status.returncode or hashlib.file_digest(open(temp,'rb'),'sha256').hexdigest()!=digest:
            print(target.name,'unavailable',status.returncode,flush=True)
            return
        temp.rename(target)
    assert hashlib.file_digest(open(target,'rb'),'sha256').hexdigest()==digest
    print(target.name,'verified',flush=True)
smart=json.loads((src/'smart-lookup.json').read_bytes())
for name,h in smart['hashes'].items():
    fetch(root/'smart-lookup'/name,smart['release'].replace('/tag/','/download/')+'/'+name,h)
for i,r in enumerate(map(json.loads,(src/'smart-assets-sha256.jsonl').read_text().splitlines())):
    fetch(root/'mirror'/str(i),r['pin'],r['sha256'])
miyo=json.loads((src/'miyo.json').read_bytes())
fetch(root/miyo['asset'],miyo['url'],miyo['sha256'])
