"""Fresh matched native runs. Only verified plugins and assigned public input enter each offline client."""
import os,subprocess,sys,json,hashlib,time,platform
from pathlib import Path
base=Path(os.environ['BASE'])
assets=base/'assets'
root=base/'secure/campaign'
runs=base/'runs'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
dest=Path('research/r25c')
schedule=root/'schedule.jsonl'
assert sha(schedule)==json.load(open('research/r25/campaign.json'))['schedule']
jobs=[]
other={'Find orphaned files':'find-unlinked-files','Linter':'obsidian-linter','lexical-warm-complete':'host',
       'smart-connections-models-related-view-short-notes':'smart-connections','copilot-miyo-connected-full':'copilot'}
for job in map(json.loads,schedule.read_text().splitlines()):
    k=job['track'];arm=job['arm']
    if job['series']!='matched' or k not in ('REC-S','RET','HLT'):continue
    if k=='RET' and arm not in other:continue
    jobs.append([k,other.get(arm,arm)])
files=['scripts/benchmark-lab/native.mjs','scripts/r25c/compare.py','scripts/r25c/participant.mjs','scripts/r25c/ankirun','scripts/r25c/anki.py','scripts/r25c/search.mjs','scripts/r25b/embed.py']
frozen=dest/'free-plan.json'
proof=dict(jobs=jobs,schedule=sha(schedule),assets={p:sha(Path(p)) for p in files},candidate={p:sha(Path(p)) for p in ['main.js','manifest.json','styles.css']},machine=platform.machine(),cpu=next(s for s in open('/proc/cpuinfo') if 'model name' in s).strip(),locale='en_US.UTF-8',network='loopback',rub=0)
if sys.argv[1]=='plan':
    with frozen.open('x') as out:json.dump(dict(proof,head=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()),out,indent=2)
    sys.exit()
assert json.loads(frozen.read_bytes())==dict(proof,head=json.loads(frozen.read_bytes())['head'])
driver=r"""
import sys
from pathlib import Path
sys.path.insert(0,'scripts/native')
import run
src=Path('scripts/benchmark-lab/native.mjs').read_text().replace('from "./measure.mjs"','from "/work/scripts/benchmark-lab/measure.mjs"').replace("from '../../", "from '/work/")
def replace(a,b):
    global src
    assert src.count(a)==1,a
    src=src.replace(a,b)
replace('const count=Number(size ?? 0);','const count=0, track=size;')
replace('const plugins = [];', '''const plugins = [];
const registry=JSON.parse(fs.readFileSync('/work/delivery/benchmark/controls/releases.json'));
fs.mkdirSync(vault+'/.obsidian',{recursive:true});''')
replace("of arm === 'ai-flashcard-generator'", "of arm==='host'?[]:arm === 'ai-flashcard-generator'")
replace("  const id = source.manifest.id;", '''  const id = source?.manifest.id??name;
  const expected=source?.hashes??registry.find(r=>r.id===name).sha256;''')
replace("for (const file of ['manifest.json','main.js','styles.css'])","for(const file of ['manifest.json','main.js','styles.css'].filter(f=>expected[f]))")
replace('source.hashes[file]','expected[file]')
replace('What is the code of Lake Pine?', 'Which signal marks station Oriel?')
replace('Violet lantern','Copper fern')
replace("if(count)collection(vault,count);", '''if(track!=='REC-S')fs.cpSync('/assets/'+track+'/vault',vault,{recursive:true});''')
replace('before:sha(file)',"track,before:track==='REC-S'?sha(file):null")
replace('const child = launchObsidian(root);','let child = launchObsidian(root);')
replace('  const endpoint = await nativeEndpoint(root, child);','''  const endpoint = await nativeEndpoint(root, child);''')
replace('  await wait(\'!!document.querySelector', '  if(plugins.length)await wait(\'!!document.querySelector')
replace("if(!count)await ev", "if(track==='REC-S')await ev")
replace('  const started=Date.now();', '''  const started=Date.now();
  const task=await import('/work/scripts/r25c/participant.mjs');
  const ctx={arm,track,vault,root,plugins,result,ev,wait,send,command,click,action,btn,select};
  if(track!=='REC-S')await task.other(ctx);
  else {''')
replace("if(result.steps.length){","if(result.steps.length){")
replace('    await click(good);', '''    result.gradeStart=Date.now();
    await click(good);''')
replace('    result.automationMs=', '''    result.gradeControlGoneMs=Date.now()-result.gradeStart;
    delete result.gradeStart;
    result.automationMs=''')
replace('  result.after=sha(file);', '''  result.after=sha(file);
  await task.afterGrade(ctx);
  socket.close();
  const stopped=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');await stopped;
  child=launchObsidian(root);
  const resumed=await nativeEndpoint(root,child);
  let page2;
  for(let n=0;n<150&&!page2;n++){
    page2=(await(await fetch(resumed+'/json/list')).json()).find(p=>p.url.startsWith('app://obsidian.md/'));
    if(!page2)await delay(100);
  }
  socket=new WebSocket(page2.webSocketDebuggerUrl);
  await new Promise((ok,fail)=>{socket.onopen=ok;socket.onerror=fail});
  await wait('window.app?.workspace?.layoutReady&&'+JSON.stringify(plugins)+'.every(p=>!!app.plugins.plugins[p])');
  await delay(1200);
  result.restart={loaded:true,sameNote:sha(file)===result.after};
  await task.reopen(ctx);
  }''')
replace('} finally {','''} catch(error){
  result.failure=String(error).slice(0,320);
  throw error;
} finally {''')
with Path('/tmp/r25c-free.mjs').open('x') as f:f.write(src)
sys.exit(run.run(['node','/tmp/r25c-free.mjs','/tmp/veynrel-control',*sys.argv[1:]],'/tmp/veynrel-control',200))
"""
for k,arm in jobs:
    if sys.argv[1] not in ('run',k):continue
    case='free-'+k.lower()+'-'+arm
    path=runs/(case+'.log')
    if path.exists():continue
    print(case,flush=True)
    with path.open('xb') as f:subprocess.run([str(base/'offline'),'python','-c',driver,arm,k],stdout=f,stderr=f)
    log=path.read_text().splitlines()
    print(log[-1][-160:],flush=True)
    if not (Path(log[0])/'veynrel-control/observation.json').exists():raise RuntimeError(case)
