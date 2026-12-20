/** Instrument only the diagnostic process. The primary performance gate uses the unchanged R24 runner. */
import {measure as original} from "../r24/profile.mjs";
export {collection} from "../r24/profile.mjs";
export async function measure(ev,count){
  const result=await original(code=>ev(code.includes('button.click();')?
    code.replace('button.click();','('+instrument+')();button.click();window.probe.sync=performance.now()-begin;'):code),count);
  result.probe=await ev('window.probe');
  if(!result.probe.calls.render)throw Error('Missing opening trace');
  return result;
}
function instrument(){
  const view=app.workspace.getLeavesOfType('veynrel-health')[0].view;
  const study=app.plugins.plugins['ai-knowledge-hub'].recallAuthoring.recall;
  const calls={},ms={},start=performance.now(),events=[];
  window.probe={calls,ms,events};
  function wrap(target,name){
    const orig=target?.[name];
    if(typeof orig!=='function')return;
    calls[name]=ms[name]=0;
    target[name]=function(...args){
      const t=performance.now();
      calls[name]++;
      try{return orig.apply(this,args)}
      finally{
        const elapsed=performance.now()-t;
        if(elapsed>=1||name==='render')events.push([name,t-start,elapsed,view.route.page]);
        ms[name]+=elapsed;
      }
    };
  }
  for(const name of ['render','navigate'])wrap(view,name);
  for(const name of ['getSnapshot','initialize','library','history','fullHistory'])wrap(study,name);
  wrap(view.semantic,'recallSources');
  wrap(view.areaIndex,'activate');
  wrap(view.controller,'getState');
  wrap(HTMLElement.prototype,'focus');
}
