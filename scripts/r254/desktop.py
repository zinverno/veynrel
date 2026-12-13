"""Fresh unprivileged desktop per installed participant. No network except its own loopback."""
import ast,sys,os,subprocess,re,json
from pathlib import Path
src=Path('scripts/r25c/compare.py')
driver=next(n.value.value for n in ast.parse(src.read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='driver')
hook="with Path('/tmp/r25c-free.mjs')"
base=Path(os.environ['BASE'])
name,track,task,*arms=sys.argv[1:]
assert re.fullmatch('[a-z0-9-]+',name) and track in ('UX','HLT','PROBE','ORG','ORGFREE','ORGREF','GEN','REC-S','RET','LARGE')
assert task in ('probe','participant','gen','org','health','scale','copilot','operate','repair','references','twin','linked','mixed','restore','others')
if task!='participant':
    assert track!='REC-S'
    driver=driver.replace(hook,'replace("await task.other(ctx);",'+repr("await (await import('/work/scripts/r254/"+task+".mjs')).run(ctx);")+')\n'+hook)
for arm in arms:
    assert arm=='candidate' or re.fullmatch('[a-z0-9-]+',arm) and (base/'assets'/arm/'manifest.json').exists()
    log=base/'runs'/(name+'-'+arm+'.log')
    with log.open('xb') as f:
        proc=subprocess.run([str(base/'offline'),'python3','-B','-c',driver,arm,track],stdout=f,stderr=f)
    print(arm,proc.returncode,flush=True)
