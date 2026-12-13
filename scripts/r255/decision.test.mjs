import assert from 'node:assert/strict';
import {readDecision,promptFor} from './decision.mjs';
const a='What is the timeout?',b='What is the timeout for requests?';
const test=(right,over={},left='1 s',q1=a,q2=b,task='joint')=>{
 const v={direction:'same',targets:{left:'duration',right:'duration'},goal:'same',scope:'same',choice:'fixed',answers:'equivalent',coexist:'yes',
 quotes:[q1,left,q2,right],duplicate:true,conflict:false,...over};
 const mat=JSON.stringify([{question:q1,answers:[left]},{question:q2,answers:[right]}]);
 return readDecision(JSON.stringify(v),mat,task);
};
const c={duplicate:false,conflict:true,answers:'exclusive',coexist:'no'};
assert.equal(test('1000 ms'),'duplicate');
assert.equal(test('2 s',c),'conflict');
assert.equal(test('1 s',{duplicate:undefined},'1 s',a,b,'conflict'),'related');
assert.equal(test('2 s',{...c,conflict:undefined},'1 s',a,b,'dupe'),'related');
assert.throws(()=>test('1001 ms'));
assert.throws(()=>test('1000 ms',c));
assert.throws(()=>test('Kyoto',{},'Japan','Where is Kyoto?','Name the city in Japan'));
assert.throws(()=>test('Beta',c,'Alpha','List one option','Name an example'));
for(const o of [{direction:'different'},{scope:'different'},{quotes:[a,'1 s',b,'2 s']},{conflict:true},{label:'D'},{duplicate:1}])assert.throws(()=>test('1 s',o));
assert.equal(new Set(['dupe','joint','conflict'].map(promptFor)).size,3);
