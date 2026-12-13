from pathlib import Path
import os,subprocess,sys
b=Path(os.environ['BASE'])
q=b/'dev/UI/vault'
q.mkdir(parents=True,exist_ok=True)
(q.parent/'ui').touch()
for noun in ['tile cache','tile map','index digest','atlas tile','design guide']:
    (q/(noun.title()+'.md')).write_text('# '+noun.title()+'\n\nCheck the '+noun+' twice before export. Verify a copy with the saved checksum.\n')
if len(sys.argv)==1:
    sys.exit(subprocess.call(['research/benchmark-lab/offline','--ro-bind',str(q.parent),'/assets/RET','--ro-bind',os.environ['BGE_M3'],'/model.gguf','--ro-bind',os.environ['LLAMA'],'/llama','python3','-B','-c',"""import sys
sys.argv=['bge','candidate','RET']
exec(open('scripts/r253/bge.py').read().replace('r253/bge.mjs','r253/ui.mjs'))"""]))
