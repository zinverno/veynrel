// Explanatory categories never change a vote. Only the original validators can accept one.
import {api} from '../r25/api.mjs';
import {readDecision,tasks} from '../r255/decision.mjs';
import {readNamed} from '../r254/named.mjs';
const types={D:'duplicate',C:'conflict',U:'unrelated',R:'related'};
export function inspect(response,material,task='joint'){
 const {content,usable,finish}=response;
 const invalid=(reason,claim=null)=>({vote:'invalid',reason,claim});
 if(!usable)return invalid(finish==='length'?'length':'transport');
 let v;
 try{v=JSON.parse(content);}catch{return invalid('json');}
 if(!v||Array.isArray(v)||typeof v!=='object')return invalid('structure');
 const flags=tasks[task];
 const claim=flags?(flags.some(k=>typeof v[k]!=='boolean')?null:
     v.duplicate===true?'duplicate':v.conflict===true?'conflict':'negative'):types[v.label]??null;
 const targets=task==='current'?v.targets:[v.targets?.left,v.targets?.right];
 const cards=JSON.parse(material);
 try{
  const vote=flags?readDecision(content,material,task):(task==='schema'?readNamed:api.readAdvice)(content,material).kind;
  const uncertain=vote!=='duplicate'&&vote!=='conflict'&&[v.goal,v.direction,v.scope,v.answers,v.choice,v.coexist].includes('unclear');
  return {vote,reason:uncertain?'uncertain':vote==='duplicate'||vote==='conflict'?'positive':'negative',claim};
 }catch{
  if(!Array.isArray(targets)||targets.length!==2||!targets.every(x=>typeof x==='string'&&x.trim()&&x.length<=80)
      ||!Array.isArray(v.quotes)||v.quotes.length!==4||!v.quotes.every(x=>typeof x==='string')
      ||(flags?flags.some(k=>typeof v[k]!=='boolean')||!['same','different','unclear'].includes(v.direction):!claim)
      ||![v.scope,v.goal].every(x=>['same','different','unclear'].includes(x))
      ||!['fixed','open','unclear'].includes(v.choice)||!['yes','no','unclear'].includes(v.coexist)
      ||!['equivalent','exclusive','compatible','unclear'].includes(v.answers))return invalid('structure',claim);
  if(!v.quotes.every((q,i)=>q.length<=300&&/[\p{L}\p{N}]/u.test(q)&&
      (i%2?cards[i>>1].answers:[cards[i>>1].question]).some(s=>s.includes(q))))return invalid('quotes',claim);
  if(claim==='duplicate'||claim==='conflict'){
   if(flags&&v.direction!=='same')return invalid('direction',claim);
   if(targets[0]!==targets[1]&&task!=='current')return invalid('targets',claim);
  }
  const implied=v.goal==='same'&&v.scope==='same'&&targets[0]===targets[1]?
    ({equivalent:'D',exclusive:'C'})[v.answers]:undefined;
  const check=flags?implied:v.label;
  if(check==='D'||check==='C'){
   try{api.checkedPairVote(check,cards);}catch{return invalid('local-veto',claim);}
  }
  return invalid('inconsistent',claim);
 }
}
