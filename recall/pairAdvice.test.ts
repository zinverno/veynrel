import {expect,test} from "vitest";
import {readAdvice} from "./pairAdvice";
import {readDrafts} from "./authoring";
const material=JSON.stringify([{question:"Port v1?",answers:["Three"]},{question:"Port v1?",answers:["Five"]}]);
const vote={label:"C",target1:"property",target2:"property",choice:"fixed",goal:"same",direction:"same",detail:"same",forward:false,backward:false,coexist:"no",scope:"same",answers:"exclusive",quotes:["Port v1","Three","v1","Five"]};
test("grounded advice requires consistent judgments and evidence from both sides in order",()=>{
  expect(readAdvice(JSON.stringify(vote),material).kind).toBe("conflict");
  for(const change of [{label:"D"},{label:"R"},{goal:"unclear"},{scope:"different"},{answers:"compatible"},
    {quotes:["Port","Five","Port","Three"]},{quotes:["Port","Three","v2","Five"]},{private:"hidden"}])
    expect(()=>readAdvice(JSON.stringify({...vote,...change}),material)).toThrow();
});
test("duplicate drafts are checked before suppression, contradictory answers fail closed",async()=>{
  const draft={question:"Which port?",answer:"Three",quote:"Port three"};
  const read=(other:object)=>readDrafts(JSON.stringify({version:1,cards:[draft,{...draft,...other}]}),2,"Port three");
  expect(await read({})).toHaveLength(1);
  await expect(read({quote:"wrong"})).rejects.toThrow("invalid-output");
  await expect(read({answer:"Five"})).rejects.toThrow("invalid-output");
});

test("opposite recall directions veto a positive vote, never decide a relation",()=>{
  function check(label:string,answers:string,q1:string,a1:string,q2:string,a2:string) {
    return readAdvice(JSON.stringify({...vote,label,answers,forward:label==="D",backward:label==="D",coexist:label==="C"?"no":"yes",quotes:[q1,a1,q2,a2]}),
      JSON.stringify([{question:q1,answers:[a1]},{question:q2,answers:[a2]}]));
  }
  expect(()=>check("D","equivalent","Who drew Map B?","Оля.","Что нарисовала Оля?","Map B.")).toThrow();
  expect(()=>check("C","exclusive","Tag for New Bay?","X8","City with tag X8?","New Bay")).toThrow();
  expect(check("R","compatible","Tag for New Bay?","X8","City with tag X8?","New Bay").kind).toBe("related");
  expect(check("C","exclusive","Which value after 15?","12","Which value after 12?","5").kind).toBe("conflict");
  expect(check("D","equivalent","Who signs for Ada?","Ada","Who signs for Ada?","Ada").kind).toBe("duplicate");
});

test("every positive needs consistent scope, direction, precision and entailment",()=>{
  const duplicate={...vote,label:"D",answers:"equivalent",forward:true,backward:true,coexist:"yes"};
  const equal=material.replace("Five","Three");
  const check=(patch:object)=>readAdvice(JSON.stringify({...duplicate,quotes:["Port","Three","v1","Three"],...patch}),equal);
  expect(check({}).kind).toBe("duplicate");
  for(const field of ["goal","scope","direction","detail"])for(const value of ["different","unclear"]){
    expect(()=>check({[field]:value})).toThrow();
    expect(()=>readAdvice(JSON.stringify({...vote,[field]:value}),material)).toThrow();
  }
  for(const patch of [{forward:false},{backward:false},{coexist:"unclear"},{forward:1},{coexist:"no"}])
    expect(()=>check(patch)).toThrow();
  for(const patch of [{forward:true},{backward:true},{coexist:"yes"},{coexist:"unclear"},{detail:undefined},{target2:"other"},{choice:"open"},{choice:"unclear"},{target1:""}])
    expect(()=>readAdvice(JSON.stringify({...vote,...patch}),material)).toThrow();
});
