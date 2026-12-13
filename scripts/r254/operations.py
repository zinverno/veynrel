"""Public subset only. No account data, profile paths or generation IDs."""
import importlib,os,json,shutil
from pathlib import Path
exp=importlib.import_module('export')
record=exp.control
root=exp.root
base=exp.base
out={}
for task in ('linked','mixed','transfer'):
    exp.logs=(base/'transfer' if task=='transfer' else base)/'runs'
    for arm in ('candidate','clip-tidy'):
        k=task+'-'+arm
        row=record(k,'records')
        assert len(row['records']) in range(1,21) and not row.get('modified')
        out[k]=row
exp.logs=base/'runs'
for prefix,name in [('actions2','fileorganizer2000'),('actions','note-mover-shortcut'),('movers','ai-organizer'),
        ('movers','opdoc-ai-auto-organizer'),('movers','kzyiym-inbox-curator')]:
    row=record(prefix+'-'+name,'records','count','methods')
    if 'records' in row:assert len(row['records'])==20
    out[name]=row
out['rename-probe']=record('reference-candidate','initial','moved')
out['fault']=record('restore2-candidate','ambiguous','fragment','preview','stale','writes','stopped','after','restore','restored','text')
assert out['fault']['restored'] and out['fault']['stopped']=='interrupted'
out['earlier']={k:record(k,'records') for k in ('links1-candidate','links2-candidate','mixed-dev-candidate')}
assert '/home/' not in json.dumps(out) and 'Bearer ' not in json.dumps(out)
exp.write('operations',out)
