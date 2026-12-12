import assert from "node:assert/strict";
import { measure as previous } from "../benchmark-lab/measure.mjs";
export { collection } from "../benchmark-lab/measure.mjs";

export async function measure(ev, count) {
  await ev("(" + setup + ")()");
  const first = await previous(ev, count);
  const extended = await ev("(" + daily + ")()");
  assert.equal(extended.daily.length,10);
  assert.equal(extended.reviewed,11);
  assert.equal(extended.error,undefined);
  assert.equal(extended.view,true);
  return {...first,...extended};
}

function setup() {
  const adapter=app.vault.adapter;
  const trace=window.studyTrace={};
  for (const method of ["read","write"]) {
    const original=adapter[method].bind(adapter);
    adapter[method]=async (path,...args)=>{
      if (!path.includes("/recall/")) return original(path,...args);
      const start=performance.now();
      const value=await original(path,...args);
      const entry=trace[method]??={n:0,ms:0,units:0};
      entry.n++;
      entry.ms+=performance.now()-start;
      entry.units+=(method==="write"?args[0]:value).length;
      return value;
    };
  }
}

async function daily() {
  const study=app.plugins.plugins["ai-knowledge-hub"].recallAuthoring.recall;
  const io=()=>Object.fromEntries(Object.entries(window.studyTrace).map(([k,v])=>[k,{...v}]));
  const firstIO=io();
  const daily=[];
  for(let n=0;n<10;n++){
    study.revealAnswer();
    const start=performance.now();
    await study.rate("good");
    const gradeMs=performance.now()-start;
    const snap=study.getSnapshot();
    if(snap.session?.reviewed!==2+n || snap.error) throw Error("Grade failed");
    daily.push({gradeMs,io:io()});
  }
  const {session,error}=study.getSnapshot();
  study.endSession();
  const wait=async selector=>{
    for(let i=0;i<200;i++){
      const target=document.querySelector(selector);
      if(target)return target;
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    throw Error("View timed out");
  };
  app.commands.executeCommandById("ai-knowledge-hub:veynrel-open-health");
  const button=await wait("[data-health-action=overview-recall]");
  const begin=performance.now();
  button.click();
  const view=!!await wait("[data-health-action=recall-start]");
  const openMs=performance.now()-begin;
  return {firstIO,daily,reviewed:session.reviewed,error,view,openMs,viewDom:document.querySelectorAll("*").length};
}
