/** Supplemental diagnosis. The original 45-session gate stays untouched. */
import {measure as first} from "../r24/profile.mjs";
export {collection} from "../r24/profile.mjs";
export async function measure(ev,count){
  const result=await first(ev,count);
  const probe=await ev("("+reopen+")()");
  return {...result,probe};
}
async function reopen(){
  const view=app.workspace.getLeavesOfType("veynrel-health")[0].view;
  const study=app.plugins.plugins["ai-knowledge-hub"].recallAuthoring.recall;
  const calls={library:0,recallSources:0};
  const restore=[];
  for(const [target,key] of [[study,"library"],[view.semantic,"recallSources"]]){
    if(!target||typeof target[key]!=="function")continue;
    const fn=target[key];
    target[key]=function(...args){calls[key]++;return fn.apply(this,args)};
    restore.push(()=>target[key]=fn);
  }
  const frame=()=>new Promise(r=>requestAnimationFrame(r));
  async function wait(id){
    for(let i=0;i<200;i++){
      const e=document.querySelector('[data-health-action="'+id+'"]');
      if(e)return e;
      await frame();
    }
    throw Error("missing "+id);
  }
  const times=[];
  try{
    for(let i=0;i<12;i++){
      view.navigate({page:"home"});
      const button=await wait("overview-recall");
      await frame();await frame();
      const start=performance.now();
      button.click();
      const sync=performance.now()-start;
      await wait("recall-start");
      times.push({sync,open:performance.now()-start});
      await frame();await frame();
      if(document.querySelector('[data-recall-panel="library"]')?.open)throw Error("library expanded");
    }
  }finally{for(const undo of restore)undo()}
  return {times,calls,instrumented:restore.length};
}
