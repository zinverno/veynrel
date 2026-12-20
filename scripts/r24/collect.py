from pathlib import Path
import os,json,shutil,hashlib,sys
base=Path(os.environ['BASE'])
out=Path('research/r24/native')
out.mkdir(exist_ok=True)
media=base/'delivery'
screens=media/'screens'
screens.mkdir(exist_ok=True)
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assets={p:digest(Path(p)) for p in ['main.js','manifest.json','styles.css']}
def copy(a,b):
 if b.is_file(): assert digest(a)==digest(b)
 else:shutil.copyfile(a,b)
for name in sys.argv[1:]:
 log=(base/'runs'/(name+'.log')).read_text().splitlines()
 meta=json.loads(log[-1])
 folder=Path(log[0])/Path(meta['root']).name
 assert meta['exitCode']==0 and meta['processGroupClean'] and meta['cdpClosed']
 d=json.loads((folder/'report.json').read_bytes())
 assert not d['exceptions']
 if name.startswith('history-') or name=='feature-video':
  assert d['passed'] and not d['providerRequests'] and d['artifacts']==assets and len(meta['cdpPorts'])==2
  dst=d['scenario']
  if name=='feature-video':
   assert dst=='r24-workshop' and d['measuredMs']>0 and d['fullLog']==2 and len(d['checks'])==27
   copy(folder/'recall.mp4',media/'Recall-native-R24.mp4')
   for image in folder.glob('*.png'):copy(image,screens/image.name)
  else:
   n=name.split('-')[1]
   assert dst=='r24-'+n and 0<d['initialization']['n']<=19 and len(d['checks'])==4
   d['initialRootSHA256']=digest(base/'assets/history'/(n+'.json'))
   d['initialRootBytes']=d.pop('checkpointBytes')
  summary=d
 elif name.startswith('proof24-'):
  assert d['passed'] and d['artifacts']==assets
  dst={'fresh':'fresh2','minimal':'minimal','stable':'upgrade-stable','redesign':'upgrade-redesign'}[name.split('-')[1]]
  if dst in ['fresh2','minimal']:
   folder2=screens/('minimal' if dst=='minimal' else '.')
   folder2.mkdir(exist_ok=True)
   for image in folder.glob('*.png'):copy(image,folder2/image.name)
   if dst=='fresh2':pass
   else:d['limits']='Linux desktop with Minimal 9.1.4. No physical mobile, screen reader or offline/Sync rename inference.'
  summary=d
 else:
  assert d['status']=='PASS' and not d['externalRequests'] and d['assets']==assets
  assert all(a['before']==a['after'] for a in d['markdown'].values())
  summary={k:d[k] for k in ['scenario','checks','exceptions','versions','restart','externalRequests','schedules','status','comparison'] if k in d}
  summary['unchangedMarkdown']=len(d['markdown'])
  summary['artifacts']=d['assets']
  summary['fixtureRequests']=len(d['providerRequests'])
  summary['harness']={k:v for k,v in d['harnessHashes'].items() if k.endswith('visual.mjs') or any(s in k for s in ['recall-pair','recall-safety','resume-batch','semantic-floating-journey'])}
  if name.startswith('safety-'):
   for fn in ['two-leaves.png','local-comparison.png']:copy(folder/fn,screens/fn)
  elif name.startswith('localpair'):
   assert len(d['providerRequests'])==1 and d['providerRequests'][0]['path']=='/v1/chat/completions'
   summary['previewSHA256']=d['providerRequests'][0]['digest']
   copy(folder/'pair-preview.png',screens/'pair-preview.png')
  dst=d['scenario']
 summary['rawSHA256']=digest(folder/'report.json')
 summary['control']={k:meta[k] for k in ['exitCode','processGroupClean','cdpClosed','seconds','startedAt']}
 text=json.dumps(summary,ensure_ascii=False,indent=2)+'\n'
 assert '/home/' not in text and '127.0.0.1:' not in text
 dest=out/(dst+'.json')
 if dest.is_file(): assert dest.read_text()==text
 else:
  with dest.open('x') as f:f.write(text)
 print(dst,len(summary['checks']),summary['artifacts']['main.js'][:10])
