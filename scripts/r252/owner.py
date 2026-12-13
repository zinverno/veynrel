"""Attest native rankings against the prespecified ablation. No paid calls, no rescoring as a fresh experiment."""
from pathlib import Path
import json,os,hashlib,shutil,subprocess
base=Path(os.environ['BASE'])
root=Path('research/r252')
def read(p):return json.loads(Path(p).read_bytes())
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def control(name):
    lines=(base/'runs'/(name+'-driver.log')).read_text().splitlines()
    control=json.loads(lines[-1])
    folder=Path(lines[0])/'veynrel-control'
    report=read(folder/'observation.json')
    assert all(report['hashes']['candidate/'+f]==sha(f) for f in ('main.js','manifest.json','styles.css'))
    assert control['processGroupClean'] and control['exitCode']==0 and control['cdpClosed'] and not report.get('failure')
    return dict(raw=sha(folder/'observation.json'),seconds=control['seconds'],exit=0,isolated=True),report,folder
verification,x,d=control('dense')
assert not x['modified'] and len(x['queries'])==32
ret=read(root/'retrieval.json')
for key,field in [('bge-dense','paths'),('bge-dense-pool','limited')]:
    verification[key]=sum(v['id']==d['id'] and v['paths'][:10]==d[field] for v,d in zip(ret[key],x['queries'],strict=True))
    assert verification[key]==32
ux,x,d=control('ux')
assert x['actionsToGrade']==3 and x['unchanged'] and x['resume']['session']==x['topic']['session']
assert x['start']['summary']['due']==x['undo']['summary']['due']==3 and len(x['sent'])==3
ux.update(actions=x['steps'],before=x['start']['summary'],graded=x['topic']['summary'],undo=x['undo']['summary'],
    selectedNoteOnly=True,sourceUnchanged=x['unchanged'],restoredSession=True,localInputs=x['sent'])
dest=base/'delivery/screens/r252'
dest.mkdir(parents=True,exist_ok=True)
for p in d.glob('*.png'):shutil.copyfile(p,dest/p.name)
shutil.copyfile(control('dense')[2]/'end.png',dest/'semantic.png')
frozen=read(root/'freeze.json')
for f,h in frozen['files'].items():
    original=subprocess.check_output(['git','show',frozen['head']+':'+f])
    assert hashlib.sha256(original).hexdigest()==h
    if f=='semantic/hybrid.ts':assert not Path(f).exists()
    elif f=='semantic/semanticSearchService.ts':
        assert Path(f).read_bytes()==subprocess.check_output(['git','show','638e68e:'+f])
    else:assert sha(f)==h
with (root/'owner-proof.json').open('x') as out:json.dump(dict(build=sha('main.js'),preUnblind=frozen['build'],search=verification,ux=ux),out,indent=2)
