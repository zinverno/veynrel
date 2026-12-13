"""Allow-listed native observations only. Do not copy model messages or profile paths."""
import os,runpy,json
from pathlib import Path
exp=runpy.run_path('scripts/r254/export.py')
record=exp['control']
root=Path('research/r255')
base=Path(os.environ['BASE'])
out={}
def logs(d):record.__globals__['logs']=d/'runs'
for i in range(4):
    name=f'org{i}'
    logs(base/name)
    for arm in ('candidate','clip-tidy'):
        k=name+'-'+arm
        row=record('apply-'+arm,'records')
        assert len(row['records']) in range(1,25) and not row.get('modified')
        out[k]=row
logs(base/'fault-final')
out['twin']=record('fault-twin-candidate','short','explicit','same','restored')
assert out['twin']['short']['error']=='links' and out['twin']['same'] and out['twin']['restored']
out['fault']=record('fault-restore-candidate','fullPreview','pathsChecked','ambiguous','fragment','preview','stale','writes','stopped','after','restore','restored','text')
f=out['fault']
assert f['fullPreview'] and f['pathsChecked'] and f['restored'] and f['stopped']=='interrupted' and f['stale']=='stale'
assert f['ambiguous']['error'] and f['fragment']['error']
logs(base/'verified')
out['desktop']={'ux':record('ux-driver','actionsToGrade','unchanged','undoClicks'),'moc':record('moc2-driver','checks')}
raw=json.dumps(out,ensure_ascii=False,indent=2)
assert not any(k in raw for k in ('/home/','Bearer ','"input":','sk-or-'))
with (root/'operations.json').open('x') as stream:stream.write(raw+'\n')
