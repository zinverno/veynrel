"""Capability run. Pinned files, no credentials. No substitute for an unconfigured cloud service."""
from pathlib import Path
import ast,sys,json,subprocess,hashlib,shutil,os
base=Path(os.environ['BASE'])
assets=base/'assets'
root=base/'secure/campaign'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=json.loads(Path('delivery/benchmark/controls/releases.json').read_bytes())
subprocess.run(['sha256sum','-c','--quiet','SHA256SUMS'],cwd=root,check=True)
assert sha(root/'schedule.jsonl')==json.loads(Path('research/r25/campaign.json').read_bytes())['schedule']
mapping={'note-companion':'fileorganizer2000','opdoc':'opdoc-ai-auto-organizer','Advanced Note Mover':'note-mover-shortcut','inbox-curator':'kzyiym-inbox-curator'}
jobs=[(job['track'],mapping.get(job['arm'],job['arm'])) for job in map(json.loads,(root/'schedule.jsonl').read_text().splitlines()) if job['series']=='matched' and job['track']=='ORG' and job['arm']!='raw-model-advisory']
jobs+=[('HLT','candidate'),('HLT','find-unlinked-files'),('HLT','obsidian-linter'),('RET','copilot'),('RET','host')]
if sys.argv[1]=='prepare':
    folder=Path(os.environ['COMPETITOR_FILES'])
    for track in ['ORG','HLT']:
        shutil.copytree(root/'inputs'/track,assets/track)
    versions={}
    for track,name in jobs:
        if name in ('host','candidate'):continue
        row,=[r for r in prior if r['id']==name]
        dest=assets/name
        dest.mkdir(exist_ok=True)
        for f,h in row['sha256'].items():
            assert f in ('main.js','manifest.json','styles.css')
            src=folder/name/f
            if not (dest/f).exists():
                assert sha(src)==h
                shutil.copyfile(src,dest/f)
            assert sha(dest/f)==h
        versions[name]=dict(version=json.loads((dest/'manifest.json').read_bytes())['version'],files=row['sha256'])
    with Path('research/r252/other-plan.json').open('x') as out:json.dump(dict(jobs=jobs,versions=versions,build=sha(Path('main.js'))),out,indent=2)
    sys.exit(0)
assert json.loads(Path('research/r252/other-plan.json').read_bytes())['build']==sha(Path('main.js'))
driver=next(n.value.value for n in ast.parse(Path('scripts/r25c/compare.py').read_text()).body if isinstance(n,ast.Assign) and getattr(n.targets[0],'id',None)=='driver')
hook="with Path('/tmp/r25c-free.mjs')"
driver=driver.replace(hook,"""replace('await task.other(ctx);',"await (await import('/work/scripts/r252/other.mjs')).run(ctx);")
"""+hook)
for track,arm in jobs:
    path=base/'runs'/('free-'+track+'-'+arm+'.log')
    if path.exists():continue
    print(track,arm,flush=True)
    with path.open('xb') as f:r=subprocess.run([str(base/'offline'),'python','-c',driver,arm,track],stdout=f,stderr=f)
    print(r.returncode,flush=True)
