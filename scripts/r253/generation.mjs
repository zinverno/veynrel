// Run only inside the disconnected synthetic lab. Extract real prompt builders from pinned bundles.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {api,defaults,write} from '../r25/api.mjs';
assert.equal(fs.readFileSync('/proc/net/route','utf8').trim().split('\n').length,1);
const bundle=n=>fs.readFileSync('/assets/'+n+'/main.js','utf8');
const part=(s,start,end)=>{
  const i=s.indexOf(start),j=s.indexOf(end,i+start.length);
  assert(i>=0&&j>i);
  return s.slice(i,j);
};
const t=bundle('true-recall');
const trueRecall=vm.runInNewContext([
  part(t,'function Gy(t)','var _T='),part(t,'function tI(t)','var eI,vY'),
  'let '+part(t,'vY=`\nCard quality','.trim()});function axe')+'.trim();',
  part(t,'function axe(t,e)','function cxe('),part(t,'function uxe(t)','var Idt,pxe'),
  'let '+part(t,'Idt="No existing cards','});function Mdt')+';',
  part(t,'function Mdt(t)','var nI=q('),
  'let So="builtin-basic",'+part(t,'Ou="builtin-basic-flashcards"', ',Sc="builtin-basic-pro-flashcards"')+';',
  'text=>Fh({preset:Hw,noteType:{fields:["Front","Back"],slug:"basic"},text})'
].join('\n'));
const d=bundle('decks');
const decks=vm.runInNewContext([part(d,'var Mr="===END==="',',_H=')+';',part(d,'var Jy=60,o3=200','l(yie,'),part(d,'function Y1(i)','l(Y1,'),'Y1'].join('\n'));
const ai=vm.runInNewContext(bundle('ai-flashcard-generator')+';({buildFlashcardPrompt,buildStructuredRequestBody,resolvePromptInstructions,validateFlashcardResponse,analyzeCards})',
  {module:{exports:{}},require:n=>{assert.equal(n,'obsidian');return new Proxy({},{get:()=>class {}})},TextEncoder});
const cases=JSON.parse(fs.readFileSync('/sources'));
const prompts=[];
for(const {id,text} of cases){
 const count=3,opts={...api.DEFAULT_GENERATION_OPTIONS,count,instructions:api.groundedGeneration};
 const push=(arm,system,user,format,followup)=>{
   const messages=[{role:'system',content:system},{role:'user',content:user}];
   if(followup)messages.push({role:'user',content:followup});
   assert(messages.every(m=>m.content)&&user.includes(text));
   prompts.push({id,arm,format,messages,max_tokens:768,input:Buffer.byteLength(JSON.stringify(messages))+192});
 };
 const v=api.recallRoles(defaults[1],api.prepareRecallSource(text),opts);
 push('veynrel',v.system,v.user,'object');
 const a=JSON.parse(ai.buildStructuredRequestBody(ai.buildFlashcardPrompt(text,count,
   ai.resolvePromptInstructions({presetId:'notes',count,targetLanguage:'',customPrompt:''})),count));
 push('ai-flashcard-generator',a.systemInstruction.parts[0].text,a.contents[0].parts[0].text,'object');
 const tr=trueRecall(text);
 push('true-recall',tr.systemPrompt,tr.userContent,'array');
 const deck=decks({sourceContext:text,prompt:'Generate at most three cards.',cardType:'basic'});
 push('decks',deck.system,deck.user,'plain',deck.followupUser);
}
assert.equal(prompts.length,32);
if(!fs.existsSync('/samples'))write('/tmp/gen.json',prompts);
else {
 const samples=JSON.parse(fs.readFileSync('/samples'));
 assert.equal(samples.length,prompts.length);
 const parsed=[];
 for(const [i,{arm,id}] of prompts.entries()){
   const {content,usable}=samples[i];
   const source=cases.find(x=>x.id===id).text;
   let cards=[],state='invalid';
   try{
     assert(usable);
     if(arm==='veynrel'){
       if(JSON.parse(content).version===1&&JSON.parse(content).cards?.length===0&&Object.keys(JSON.parse(content)).length===2)cards=[];
       else cards=(await api.readDrafts(content,3,source)).map(x=>x.line.split('::'));
     }else if(arm==='true-recall'){
       cards=JSON.parse(content.trim().replace(/^```json\s*([\s\S]*)\s*```$/i,'$1')).map(c=>[c.Front,c.Back]);
     }else if(arm==='decks'){
       cards=content.trim().replace(/===COVERED===$/,'').split('===END===').map(s=>s.trim()).filter(Boolean).map(s=>['FRONT','BACK'].map(k=>s.split('\n').find(l=>l.startsWith(k+':')).slice(k.length+1).trim()));
       assert(cards.length);
     }else cards=ai.validateFlashcardResponse(JSON.parse(content),3).cards.map(c=>[c.question,c.answer]);
     assert(cards.every(pair=>pair.length===2&&pair.every(s=>typeof s==='string'&&s.trim())));
     state=cards.length?'cards':'empty';
   }catch{cards=[]}
   parsed.push({id,arm,cards,state});
 }
 write('/tmp/parsed.json',parsed);
}
