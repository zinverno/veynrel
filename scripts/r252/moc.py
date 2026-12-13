"""Use the same isolated two-note profile as the UX test and no external network."""
import ast,os,sys,subprocess
from pathlib import Path
base=Path(os.environ['BASE'])
driver=next(n.value.value for n in ast.parse(Path('scripts/r25c/compare.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='driver')
hook="with Path('/tmp/r25c-free.mjs')"
driver=driver.replace(hook,"""replace('await task.other(ctx);',"await (await import('/work/scripts/r252/moc.mjs')).run(ctx);")
"""+hook)
sys.exit(subprocess.call([str(base/'offline'),'python','-c',driver,'candidate','UX']))
