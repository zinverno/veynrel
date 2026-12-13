"""One real model vector for the product's dimension probe, no document or query."""
from pathlib import Path
import subprocess,os,json,shutil
base=Path(os.environ['BASE'])
assert 'Vault Audit AI embedding test' in Path('embeddings/shared.ts').read_text()
result=subprocess.check_output(['research/benchmark-lab/offline','--ro-bind',os.environ['BGE_M3'],'/model.gguf',
 '--ro-bind',os.environ['LLAMA'],'/llama','python3','-I','-B','scripts/r252/local.py','bge'],input=json.dumps(['Vault Audit AI embedding test']).encode())
path=Path(result.decode().splitlines()[0])/'vectors.bin'
assert path.stat().st_size==4096
with (base/'dimension.bin').open('xb') as f:f.write(path.read_bytes())
