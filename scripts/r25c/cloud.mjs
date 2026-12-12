import assert from "node:assert/strict";

function fixture(){
  Object.assign(plugin.settings,{model:"deepseek/deepseek-v4-pro-0813",baseUrl:"https://routerai.ru/api/v1",provider:"routerai",apiKey:"SYNTHETICKEY"});
  window.ids=recall.library().filter(c=>c.question==="Which port at Aster?").map(c=>c.id);
  window.send=async()=>{
    const t=author.preparePair(ids,true);
    try{return await t.confirm(new AbortController().signal,t.reserve);}catch{return "blocked";}
  };
  window.trace=[];
  window.fetch=async req=>{
    const url=new URL(req.url);
    if(url.origin!=="https://routerai.ru" || req.redirect!=="error" || req.credentials!=="omit")throw Error();
    const path=url.pathname.slice(7);
    trace.push(path);
    const model=plugin.settings.model;
    const ok=data=>new Response(JSON.stringify({data}));
    if(path.startsWith("/models/")){
      if(req.headers.has("Authorization"))throw Error();
      return ok({id:model,endpoints:[{provider_name:"Baidu",country:"cn",countries:["cn"],tag:"baidu",status:0,
        context_length:8192,max_completion_tokens:512,pricing:{prompt:.00008275,completion:.000249},
        pricing_units:{prompt:"token",completion:"token"},variable_pricings:[],
        supported_parameters:["reasoning","response_format","max_tokens","temperature"]}]});
    }
    if(req.headers.get("Authorization")!=="Bearer SYNTHETICKEY")throw Error();
    if(path==="/credits")return ok({credits:5});
    if(path==="/key")return ok({limit:5,limit_remaining:4,disabled:false});
    if(path==="/generation")return ok({id:url.searchParams.get("id"),model,provider:"baidu",has_web_search:false,
      total_cost:.04,usage:{input_tokens:80,input_cached_tokens:128,output_tokens:55}});
    if(path!=="/chat/completions" || req.method!=="POST")throw Error();
    const body=await req.json();
    const material=body.messages[1].content;
    window.sent=material;
    if(window.lose)return new Response("broken",{headers:{"X-Generation-Id":"rai-unknown"}});
    const quotes=JSON.parse(material).flatMap(c=>[c.question,c.answers[0]]);
    const content=JSON.stringify({label:"C",targets:["property","property"],choice:"fixed",goal:"same",coexist:"no",scope:"same",answers:"exclusive",quotes});
    return new Response(JSON.stringify({id:"rai-known",model,usage:{cost:.04,prompt_tokens:208,completion_tokens:55},
      choices:[{finish_reason:"stop",message:{content}}]}),{headers:{"X-Generation-Id":"rai-known"}});
  };
}
export async function runScenario({ev,wait,pass,shot,click,openRecall,openNote,report,pause,restart}){
  const video=process.env.RECALL_VIDEO==="1";
  report.scenario=video?"r25c-cloud-video":"r25c-cloud";
  const setup=async()=>{
    await ev("app.setting.close();void 0");
    if(video)await openNote("Study EN.md");
    await openRecall();
    await ev("recall.refreshCards()");
    await wait("recall.library().some(c=>c.path==='Panel.md')");
    await pause(700);
    await ev("("+fixture.toString()+")()");
    await pass("Two explicit study cards available; model access stubbed in the isolated renderer","ids.length===2 && !trace.length");
  };
  await setup();
  const panel="document.querySelector('[data-recall-panel=library]')";
  await ev(panel+".open=true;void 0");
  await wait("!!"+panel+".querySelector('input[type=search]')");
  await ev(`(()=>{const e=${panel}.querySelector('input[type=search]');e.value='Malachite';e.dispatchEvent(new Event('input'))})()`);
  await click("recall-neighbors");
  await wait(panel+".textContent.includes('Малахит')");
  await pass("Cross-script lead is available without a request","trace.length===0");
  await ev(`(()=>{const e=${panel}.querySelector('input[type=search]');e.value=recall.library().filter(c=>c.path==='Rank.md').at(-1).question;e.dispatchEvent(new Event('input'))})()`);
  await click("recall-neighbors");
  const more="document.querySelector('[data-health-action=recall-more-neighbors]')";
  const visible="[...document.querySelectorAll('[data-health-action=recall-defer]')].filter(e=>!e.closest('details').hidden).length";
  await wait("!!"+more);
  report.priority=await ev(visible);
  await pass("Priority queue is smaller than the full set",visible+">0 && "+visible+"<9 && trace.length===0");
  await ev(more+".scrollIntoView({block:'center'})");await pause(350);
  await shot("00-ranked");if(video)await pause(1600);
  await click("recall-more-neighbors");
  await pass("Reviewers can recover every secondary candidate without network or grades",visible+"===9 && !trace.length && !recall.history().memory.events.length");
  await ev(`(()=>{const e=${panel}.querySelector('input[type=search]');e.dispatchEvent(new Event('input'))})()`);
  await click("recall-neighbors-deep");
  await wait(visible+">"+report.priority);
  report.deep=await ev(visible);
  await pass("Deep review widens the local set only on request",visible+"===9 && !trace.length && !recall.history().memory.events.length");
  await click("recall-quality");
  await wait("!!document.querySelector('[data-health-action=recall-cloud-preview]')");
  await ev("window.pairRow=[...document.querySelectorAll('[data-health-action=recall-cloud-preview]')].find(x=>x.closest('details').textContent.includes('Aster')).closest('details');pairRow.open=true;pairRow.querySelector('[data-health-action=recall-cloud-preview]').click();void 0");
  await wait("!!pairRow.querySelector('pre')");
  await pass("Unchecked consent blocks submission. No provider traffic or private source in preview",
    "pairRow.querySelector('[data-health-action=recall-cloud-send]').disabled && !/PRIVATE_NOTE_BODY|Panel.md|SYNTHETICKEY/.test(pairRow.querySelector('pre').textContent) && !trace.length");
  await ev("pairRow.querySelector('pre').scrollIntoView({block:'center'})");await pause(300);
  await shot("01-consent");if(video)await pause(2000);
  await ev("pairRow.querySelector('input[type=checkbox]').click();pairRow.querySelector('[data-health-action=recall-cloud-send]').click();void 0");
  await wait("pairRow.textContent.includes('Model suggestion') || pairRow.textContent.includes('No verified result')");
  report.firstTrace=await ev("trace");
  console.log(report.firstTrace);
  await pass("One bounded POST, rendered advice and excerpts, no vault metadata or schedule change",
    "pairRow.textContent.includes('Verify question') && trace.filter(x=>x==='/chat/completions').length===1 && pairRow.querySelector('pre').textContent.endsWith(sent) && !recall.history().memory.events.length");
  await ev("pairRow.lastElementChild.scrollIntoView({block:'center'})");await pause(300);
  await shot("02-result");if(video)await pause(2000);
  assert.equal(await ev("window.lose=true;send()"),"blocked");
  await pass("A broken body after headers keeps the generation ID pending","trace.filter(x=>x==='/chat/completions').length===2");
  await restart();await setup();
  assert.equal(await ev("send()"),"blocked");
  await pass("No retry or even metadata fetch after restart","!trace.length && !recall.history().memory.events.length");
  const read="new Promise(resolve=>{const r=indexedDB.open('veynrel-recall-pair-billing');r.onsuccess=()=>{const db=r.result,q=db.transaction('attempts').objectStore('attempts').getAll();q.onsuccess=()=>{resolve(q.result);db.close()}}})";
  const rows=await ev(read);
  assert.deepEqual(rows.map(r=>r.status).sort(),["settled","unknown"]);
  assert(!/Aster|SYNTHETICKEY|Seven|Six|Panel.md|PRIVATE_NOTE_BODY/.test(JSON.stringify(rows)));
  report.checks.push("Durable records preserve intent and receipt status without cards, key or path");
  assert.equal(await ev("author.reconcilePair(new AbortController().signal)"),.04);
  assert((await ev(read)).every(r=>r.status==="settled"));
  await pass("Explicit read-only reconciliation releases the hold without replay or grading",
    "trace.length===1 && trace[0]==='/generation' && !recall.history().memory.events.length");
  if(video){
    await ev("author.requestGeneration();void 0");
    const button="document.querySelector('[data-health-action=recall-grounded-instructions]')";
    await wait("!!"+button);
    await ev("window.optional="+button+";optional.closest('details').open=true;window.extra=optional.parentElement.querySelector('textarea');extra.value='Use English.';optional.click();optional.click();extra.scrollIntoView({block:'center'});void 0");
    await pass("Opt-in generation keeps custom text, adds the guard once and makes no request",
      "extra.value.startsWith('Use English.') && extra.value.split('Plan one question').length===2 && author.getSnapshot().options.instructions===extra.value && trace.length===1");
    await pause(450);await shot("03-generation");await pause(1500);
    await ev("author.cancelConfirmation();void 0");
  }
}
