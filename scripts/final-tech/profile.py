"""Generate a private desktop probe from the pinned runner with the same ready boundary."""
from pathlib import Path
import sys
probe,arm,n=sys.argv[1:]
assert probe in ('diagnostic','timed') and arm in ('empty','candidate','redesign') and n in ('1000','5000','10000')
sys.argv=['-',arm,n]
template=Path('scripts/r24/run-native').read_text().split("<<'PY'\n")[1].rsplit('\nPY',1)[0]
before,after=template.split("with Path('/tmp/r24-profile.mjs')")
exec(before)
if probe=='diagnostic':
    replace("  socket = new WebSocket", "  result.pageMs=Date.now()-start;socket = new WebSocket")
    replace("  await wait('window.app?.workspace?.layoutReady');","  result.connectedMs=Date.now()-start;await wait('window.app?.workspace?.layoutReady');")
    pos=src.index("  await ev('[...document.querySelectorAll(\".mod-trust-folder")
    src=src[:pos]+"""
  result.promptMs=Date.now()-start;
  await ev(`(()=>{
    const trace=window.startTrace={reads:0,recallReads:0,writes:0,subscriptions:0,loads:0};
    for (const [obj,name] of [[app.vault.adapter,'read'],[app.vault.adapter,'write'],[app.vault,'on'],[app.workspace,'on']]) {
      const orig=obj[name]; obj[name]=function(...args){
        trace[name==='on'?'subscriptions':name+'s']++;
        if(name==='read'&&String(args[0]).includes('/recall/')) trace.recallReads++;
        return orig.apply(this,args);
      }
    }
    const load=app.plugins.loadPlugin;
    app.plugins.loadPlugin=async function(id,...args){
      if(id!=='ai-knowledge-hub')return load.call(this,id,...args);
      trace.loads++;trace.trustMs=performance.now()-trace.click;
      const t=performance.now();
      try{return await load.call(this,id,...args);}finally{trace.loadMs=performance.now()-t;}
    };
    trace.click=performance.now();
  })()`);
"""+src[pos:]
    replace("\n  await delay(1400);","""\n  await delay(1400);
  result.loadTrace=await ev('({...startTrace,preScan:app.plugins.plugins["ai-knowledge-hub"].recallAuthoring.recall.getSnapshot().loadState})');""")
replace("\n  await delay(1400);","""\n  fs.writeFileSync(root+'/ready.json',JSON.stringify({readyMs:result.readyMs,phases:result.phases}),{flag:'wx',flush:true});
  await delay(1400);""")
exec("with Path('/tmp/r24-profile.mjs')"+after)
