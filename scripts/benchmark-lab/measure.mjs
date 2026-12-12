import assert from 'node:assert/strict';
import fs from 'node:fs';

export function collection(vault, count) {
  assert([1000,5000,10000].includes(count));
  for (let n=0;n<10;n++) {
    const rows = Array.from({length:count/10},(_,i)=>'#flashcards/unit'+n+' Unit '+n+' question '+i+'::Answer '+i);
    fs.writeFileSync(vault+'/Unit'+n+'.md','## Flashcards\n'+rows.join('\n')+'\n');
  }
}

export async function measure(ev,count) {
  const values = await ev('('+String(inHost)+')()');
  assert.equal(values.count,count);
  assert.equal(values.attempts,1);
  assert.equal(values.warm.length,10);
  return values;
}

// This function runs inside the pinned desktop instance, never on a personal vault.
async function inHost() {
  const recall=app.plugins.plugins['ai-knowledge-hub'].recallAuthoring.recall;
  const adapter=app.vault.adapter;
  const io={};
  for (const method of ['read','write']) {
    const orig=adapter[method];
    adapter[method]=function(path,...args) {
      const key=(path.endsWith('.md')?'markdown':'metadata')+method;
      io[key]=(io[key]??0)+1;
      return orig.call(this,path,...args);
    };
  }
  const clock=()=>performance.now();
  const t0=clock();
  await recall.initialize();
  await recall.refreshCards();
  const scanMs=clock()-t0;
  const count=recall.getSnapshot().summary.active;
  const initial={...io};
  const warm=[];
  for(let i=0;i<10;i++) {
    const t=clock();
    recall.setScope({kind:'study',tag:'flashcards/unit'+i});
    if(recall.getSnapshot().summary.active!==count/10)throw Error('wrong scope');
    const t1=clock();
    const card=recall.service.listDue(Date.now(),1,{kind:'study',tag:'flashcards/unit'+i});
    if(card.length!==1)throw Error('missing due');
    warm.push({filterMs:t1-t,queueMs:clock()-t1});
  }
  const filtered={...io};
  const t2=clock();
  await recall.startSession();
  recall.revealAnswer();
  const t3=clock();
  await recall.rate('good');
  const gradeMs=clock()-t3;
  return {count,scanMs,warm,startMs:t3-t2,gradeMs,attempts:recall.getSnapshot().session?.reviewed,initial,filtered,graded:io,
    heapBytes:performance.memory?.usedJSHeapSize,dom:document.querySelectorAll('*').length};
}
