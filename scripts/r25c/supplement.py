"""Supplemental stock operations in separate clean clients, without altering the matched first trial."""
from pathlib import Path
import ast,os,subprocess
driver=next(n.value.value for n in ast.parse(Path('scripts/r25c/compare.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='driver')
hook="with Path('/tmp/r25c-free.mjs')"
assert driver.count(hook)==1
driver=driver.replace(hook,"""replace('  await task.afterGrade(ctx);', '''
  await task.afterGrade(ctx);
  await (await import("/work/scripts/r25c/supplement.mjs")).act(ctx);
  result.afterSupplement=sha(file);''')
replace('sameNote:sha(file)===result.after','sameNote:sha(file)===result.afterSupplement')
replace('await task.reopen(ctx);','await (await import("/work/scripts/r25c/supplement.mjs")).reopen(ctx);')
"""+hook)
for arm in ['flashcard-studio','pdl-flashcard','true-recall']:
    log=Path(os.environ['BASE'])/'runs'/('stock-'+arm+'.log')
    if log.exists():continue
    with log.open('xb') as f:
        rc=subprocess.call(['research/benchmark-lab/offline','python3','-B','-c',driver,arm,'REC-S'],stdout=f,stderr=f)
        print(arm,rc,flush=True)
