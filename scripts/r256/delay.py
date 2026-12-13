"""Diagnostic-only native probe. Run under the network-isolated Benchmark Lab launcher."""
from pathlib import Path
import sys
sys.path.insert(0,'scripts/native')
import run
delay=int(sys.argv[1])
assert delay in (0,450)
src=Path('scripts/recall-topics-native.mjs').read_text()
assert Path.cwd()==Path('/work')
src=src.replace("from './native/session.mjs'","from '/work/scripts/native/session.mjs'").replace("const ROOT = fileURLToPath(new URL('../', import.meta.url));","const ROOT='/work/';")
a=src.index("  await key('z'); await pass('One native Ctrl+Z")
b=src.index('  report.providerRequests = requests.length; report.passed = true;',a)
src=src[:a]+"""
  report.delayMs=DELAY;
  // Block this synthetic renderer only. No plugin hooks, extra saves, retries or second keypress.
  const stall=async after=>ev('setTimeout(()=>{const end=performance.now()+'+report.delayMs+';while(performance.now()<end){}},'+after+');void 0');
  const startUndo=performance.now();
  await stall(300);
  await key('z');
  const observe=async()=>({
    elapsedMs:Math.round(performance.now()-startUndo),
    editor:await ev('editor.getValue()===before'),
    disk:fs.readFileSync(vault+'/Study RU.md','utf8')===await ev('before'),
    active:await ev('recall.getSnapshot().summary.active')
  });
  report.atOriginalCheck=await observe();
  await wait("editor.getValue()===before && recall.getSnapshot().summary.active===0");
  report.converged=await observe();
  assert(report.converged.disk && report.converged.editor && report.converged.active===0);
  await openRecall();
  await ev('recall.refreshCards()');
  report.imports=[];
  const measured=async action=>{
    if(action!=='recall-import-apply')return click(action);
    const start=performance.now();
    const path=await ev("port24.action('apply').parentElement.querySelector('p').textContent");
    await stall(10);
    await click(action);
    const row={path,clicks:1};report.imports.push(row);
    try{await wait("!!port24.action('undo')");row.confirmed=true;}
    finally{
      row.elapsedMs=Math.round(performance.now()-start);
      row.onDisk=fs.existsSync(vault+'/'+path);
      row.active=await ev("recall.service.listCards({path:"+JSON.stringify(path)+",state:'active'}).length");
    }
  };
  const {portability}=await import('/work/scripts/r24/native-portability.mjs');
  await portability({ev,wait,shot,pass,click:measured});
  assert.deepEqual(report.imports.map(r=>r.active),[2,3,1]);
  assert(report.imports.every(r=>r.onDisk&&r.confirmed));
  assert.deepEqual(report.exceptions,[]);
  }
""".replace('DELAY',str(delay))+src[b:]
with Path('/tmp/r256.mjs').open('x') as out:out.write(src)
root='/tmp/veynrel-recall-native-delay'
sys.exit(run.run(['node','/tmp/r256.mjs',root,'/work'],root,240))
