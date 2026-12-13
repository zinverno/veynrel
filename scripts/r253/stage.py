"""Recreate published synthetic inputs in a new directory without models or network."""
import json,shutil
from pathlib import Path
from project import base,lab,seals,reviews,check,project,sha
if not __debug__:raise SystemExit('Enable assertions')
base=base.resolve() if base.is_absolute() else base
if not base.is_absolute() or base.exists() or base.is_relative_to(Path.cwd()):
    raise SystemExit('BASE must be an unused absolute directory outside the checkout')
base.mkdir(mode=0o700)
(base/'runs').mkdir()
shutil.copy(lab.parent/'benchmark-lab/offline',base/'offline')
for group,digest in seals.items():
    folder=base/'blind'/group
    folder.mkdir(parents=True)
    seal=lab/'panel'/('seal-'+group+'.json')
    assert sha(seal)==digest
    shutil.copyfile(seal,folder/'seal.json')
    for name in json.loads(seal.read_bytes())['files']:
        assert Path(name).name==name
        shutil.copyfile(lab/'panel'/name,folder/name)
for name in reviews:
    shutil.copyfile(lab/'panel'/(Path(name).name+'.json'),base/'blind'/(name+'.json'))
check(base/'blind')
for group in seals:project(group)
for group,n in [('HLT',40),('RET',60),('ORG',44)]:
    assert len(list((base/'assets'/group/'vault').rglob('*.md')))==n
print('Synthetic cases ready. No engines, keys or paid tasks included.')
