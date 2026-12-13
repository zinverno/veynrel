import {expect,test} from 'vitest';
import {card} from '../r25/api.mjs';
import {prepare} from './evidence.mjs';
const delay=[['How long is the delay?','60 seconds'],['What is the duration of the delay?','60000 ms']];
const duplicate=['same','same','same','same','yes','yes','fixed','equivalent','yes'];
const conflict=['same','same','same','same','no','no','fixed','exclusive','no'];
function setup(pair=delay){
 const sources=pair.map(([question,answer],i)=>({card:card({question,answer},i),revision:'private-version-1'}));
 const {payload,verify}=prepare(sources);
 const {ticket,fields}=JSON.parse(payload);
 const check=(values=duplicate)=>[ticket,...values,...fields.map(rows=>rows.map(([id])=>id))];
 const run=(arr,current=sources)=>verify(JSON.stringify({check:arr}),current);
 return {sources,payload,check,run,verify};
}
test('verbatim local evidence, without identity, revision or path on the wire',()=>{
 const {payload,run,check,sources}=setup();
 for(const s of sources)for(const term of [s.card.id,s.revision,'Index0.md'])expect(payload).not.toContain(term);
 const result=run(check());
 expect(result.kind).toBe('duplicate');
 expect(result.proof.map(f=>f.text)).toEqual(delay.flat());
 const other=setup([delay[0],[delay[1][0],'90 seconds']]);
 expect(other.run(other.check(conflict)).kind).toBe('conflict');
});
test('same id list does not imply a relation',()=>{
 const {run,check}=setup();
 for(let i=1;i<=4;i++){
  const v=check();v[i]='different';
  expect(run(v).kind).toBe('abstain');
 }
 const uncertain=check();uncertain[7]='unclear';
 expect(run(uncertain).kind).toBe('abstain');
 for(const i of [5,6,9]){const v=check();v[i]='no';expect(()=>run(v)).toThrow();}
});
test('reverse lookup, equal answers to distinct questions, incompatible conditions and alternatives',()=>{
 const inverse=setup([['Who wrote Atlas?','Nora'],['What did Nora write?','Atlas']]);
 expect(()=>inverse.run(inverse.check())).toThrow();
 const same=setup([['Capital of France?','Paris'],['Where was Mira born?','Paris']]);
 const different=same.check();different[2]='different';
 expect(same.run(different).kind).toBe('abstain');
 // Known limit: a model lying about the property can still produce a false duplicate.
 expect(same.run(same.check()).kind).toBe('duplicate');
 const seasonal=setup([['Delay in June?','1 minute'],['Delay in July?','2 minutes']]);
 const scoped=seasonal.check(conflict);scoped[4]='different';
 expect(seasonal.run(scoped).kind).toBe('abstain');
 const choices=setup([['Give a colour.','Red'],['Name a colour.','Blue']]);
 const open=choices.check(conflict);open[7]='open';
 expect(()=>choices.run(open)).toThrow();
 open[8]='compatible';open[9]='yes';
 expect(choices.run(open).kind).toBe('abstain');
});
test('no reversal after a local veto on units, numeric equality or disagreement',()=>{
 for(const [a,b,vote] of [['1 m','1 kg',duplicate],['3 m','5 s',conflict],['1 minute','60 seconds',conflict],['8 cm','0.8 m',duplicate],['2 abc','2 xyz',duplicate]]){
  const pair=setup([['What measurement?',a],['Which measurement?',b]]);
  expect(()=>pair.run(pair.check(vote))).toThrow();
 }
});
test('preserves the existing conservative refusal for minutes vs seconds',()=>{
 const pair=setup([delay[0],[delay[1][0],'1 minute']]);
 expect(()=>pair.run(pair.check())).toThrow();
 expect(()=>pair.run(pair.check(conflict))).toThrow();
});
test('reject injected, missing, duplicated, exchanged, outdated and foreign references',()=>{
 const {check,run,verify,sources}=setup();
 for(const bad of [[],['fake'],['0.1.0.0'],['0.0.0.0','0.0.0.0'],['How long'],['1.0.0.0']]){
  const v=check();v[10]=bad;expect(()=>run(v)).toThrow();
 }
 const v=check();
 expect(()=>run(setup().check())).toThrow();
 expect(()=>run(v,sources.slice().reverse())).toThrow();
 for(const field of ['id','question','answer','revision']){
  const stale=structuredClone(sources);
  (field==='revision'?stale[0]:stale[0].card)[field]+='!';
  expect(()=>run(v,stale)).toThrow();
 }
 const body=JSON.stringify(v);
 for(const bad of ['{"check":', '{"check":[],"check":'+body+'}', '{"check":'+body+',"quotes":["fake"]}', '{"check":'+body+',"label":"D"}'])
  expect(()=>verify(bad,sources)).toThrow();
});
test('long text, repeated spans and astral characters survive exact reconstruction',()=>{
 const text='Щ'.repeat(149)+'🍂'+'Щ'.repeat(301);
 const {check,run}=setup([[text,'60 seconds'],delay[1]]);
 const v=check();
 const proof=run(v).proof.filter(r=>!r.side&&!r.kind);
 expect(proof.map(r=>r.text).join('')).toBe(text);
 expect(proof.every(r=>r.text.isWellFormed() && r.text===text.slice(r.start,r.end))).toBe(true);
 v[10].reverse();expect(()=>run(v)).toThrow();
});
test('every answer belongs to its own card and shared alternatives veto a conflict',()=>{
 const record=(prompt,answers)=>['@veynrel-card-v1 '+prompt,
  '@veynrel-card-v1 '+JSON.stringify({type:'typed',prompt,answers})];
 const v=setup([record('Name a hue',['blue','red']),record('Give a hue',['red','green'])]);
 const proposal=v.check(conflict);
 expect(proposal[11]).toHaveLength(2);
 expect(()=>v.run(proposal)).toThrow();
 expect(()=>v.run(v.check())).toThrow();
 proposal[11].pop();
 expect(()=>v.run(proposal)).toThrow();
});
test('same text in both cards does not make answer ids interchangeable',()=>{
 const v=setup([delay[0],delay[0]]);
 const proposal=v.check();
 expect(v.run(proposal).kind).toBe('duplicate');
 [proposal[11],proposal[13]]=[proposal[13],proposal[11]];
 expect(()=>v.run(proposal)).toThrow();
});
