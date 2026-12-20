import {test,expect} from 'vitest';
import {inspect} from './classify.mjs';
const m=JSON.stringify([{question:'How long?',answers:['1 s']},{question:'Duration?',answers:['1000 ms']}]);
const v={targets:{left:'duration',right:'duration'},direction:'same',goal:'same',scope:'same',choice:'fixed',answers:'equivalent',coexist:'yes',
 quotes:['How','1 s','Duration','1000 ms'],duplicate:true,conflict:false};
const run=(fields={})=>inspect({usable:true,content:JSON.stringify({...v,...fields})},m);
test('diagnostic codes never promote a refused or inconsistent vote',()=>{
 expect(run().vote).toBe('duplicate');
 for(const [patch,reason] of [[{quotes:['1 s','1000 ms']},'structure'],[{quotes:['How','one','Duration','1000 ms']},'quotes'],
  [{duplicate:false,conflict:true,answers:'exclusive',coexist:'no'},'local-veto'],[{direction:'different'},'direction'],
  [{targets:{left:'duration',right:'distance'}},'targets'],[{duplicate:false},'inconsistent']]){
  expect(run(patch)).toMatchObject({vote:'invalid',reason});
 }
 expect(run({duplicate:false,goal:'different',answers:'compatible'}).reason).toBe('negative');
 expect(run({duplicate:false,answers:'unclear'}).reason).toBe('uncertain');
 expect(inspect({usable:false,finish:'length'},m).reason).toBe('length');
 expect(inspect({usable:true,content:'{'},m).reason).toBe('json');
 expect(inspect({usable:true,content:'{}'},m)).toMatchObject({reason:'structure',claim:null,vote:'invalid'});
});
