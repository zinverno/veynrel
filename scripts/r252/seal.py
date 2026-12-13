"""Record each track's outcomes before copying its review key into the public replay kit."""
import hashlib,sys,os,json,shutil,subprocess
from pathlib import Path
src=Path(os.environ['BASE'])/'independent'
root=Path('research/r252')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
track,action=sys.argv[1:]
assert track in ('rec','ret')
seal=json.loads((src/'seal.json').read_bytes())
assert sha(src/'seal.json')==json.loads((root/'freeze.json').read_bytes())['seal']
hashes={p:sha(root/p) for p in (['predictions.json','card-routes.json','ledger.json'] if track=='rec' else ['retrieval.json'])}
target=root/(track+'-outputs.json')
if action=='lock':
    with target.open('x') as out:json.dump(hashes,out,indent=2)
elif action=='open':
    assert hashes==json.loads(subprocess.check_output(['git','show','HEAD:'+str(target)]))
    panel=root/'panel'
    panel.mkdir(exist_ok=True)
    for name in ['seal.json',*(k for k in seal['files'] if k.startswith(track+'-'))]:
        if name!='seal.json':assert sha(src/name)==seal['files'][name]
        if (panel/name).exists():assert sha(panel/name)==sha(src/name)
        else:shutil.copyfile(src/name,panel/name)
else:raise ValueError()
