"""Use the pinned desktop fixture and R25.1c launchers. Only the isolated inputs and model endpoints change."""
import os,sys,ast,subprocess
from pathlib import Path
src=Path('scripts/r25c')
def file(name):return (src/name).read_text()
if sys.argv[1] in ('smart-lookup','smart-connections'):
    code=file('lookup.py').replace('scripts/r25c/lookup.py','scripts/r252/native.py').replace('scripts/r25c/lookup.mjs','scripts/r252/lookup.mjs')
    exec(code)
elif sys.argv[1].startswith('miyo'):
    code=file('miyo.py').replace('==72','==48').replace('else 72','else 48').replace('timeout=580','timeout=1000')
    if sys.argv[1]=='miyo-pool':sys.argv[1]='pool'
    path=Path(os.environ['BASE'])/'runs'/('miyo-'+sys.argv[1]+'.py')
    path.write_text(code)
    exec(compile(code,str(path),'exec'),dict(__file__=str(path),__name__='__main__'))
else:
    mode=sys.argv.pop(1)
    assert mode in ('mini','ux')
    code=file('ret-native.py').replace('scripts/r25c/ret-native.py\',','scripts/r252/native.py\',\''+mode+'\',').replace('truncation=False','truncation=True,max_length=128').replace("        assert batch['input_ids']", """        if sys.argv[-1]=='UX':Path('/tmp/sent').write_text(json.dumps(body['input']))
        assert batch['input_ids']""")
    code=code.replace('r25c/ret-native.mjs','r252/'+('ux' if mode=='ux' else 'ret-native')+'.mjs')
    if mode=='ux':code=code.replace("'RET'","'UX'")
    exec(code)
