import {expect,test} from "vitest";
import {checkedPairVote,readAdvice} from "./pairAdvice";
import {readDrafts} from "./authoring";
const material=JSON.stringify([{question:"Port v1?",answers:["Three"]},{question:"Port v1?",answers:["Five"]}]);
const vote={label:"C",targets:["property","property"],choice:"fixed",goal:"same",coexist:"no",scope:"same",answers:"exclusive",quotes:["Port v1","Three","v1","Five"]};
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
    return readAdvice(JSON.stringify({...vote,label,answers,coexist:label==="C"?"no":"yes",quotes:[q1,a1,q2,a2]}),
      JSON.stringify([{question:q1,answers:[a1]},{question:q2,answers:[a2]}]));
  }
  expect(()=>check("D","equivalent","Who drew Map B?","Оля.","Что нарисовала Оля?","Map B.")).toThrow();
  expect(()=>check("C","exclusive","Tag for New Bay?","X8","City with tag X8?","New Bay")).toThrow();
  expect(check("R","compatible","Tag for New Bay?","X8","City with tag X8?","New Bay").kind).toBe("related");
  expect(check("C","exclusive","Which value follows red?","Blue","Which value follows blue?","5").kind).toBe("conflict");
  expect(()=>check("C","exclusive","Which value after 15?","12","Which value after 12?","5")).toThrow();
  expect(check("C","exclusive","Which value after 15?","12","Which value after 15?","5").kind).toBe("conflict");
  expect(check("D","equivalent","Who signs for Ada?","Ada","Who signs for Ada?","Ada").kind).toBe("duplicate");
});

test("every positive needs consistent scope, direction, precision and entailment",()=>{
  const duplicate={...vote,label:"D",answers:"equivalent",coexist:"yes"};
  const equal=material.replace("Five","Three");
  const check=(patch:object)=>readAdvice(JSON.stringify({...duplicate,quotes:["Port","Three","v1","Three"],...patch}),equal);
  expect(check({}).kind).toBe("duplicate");
  for(const field of ["goal","scope"])for(const value of ["different","unclear"]){
    expect(()=>check({[field]:value})).toThrow();
    expect(()=>readAdvice(JSON.stringify({...vote,[field]:value}),material)).toThrow();
  }
  for(const patch of [{targets:["title","author"]},{targets:["quantity"]},{coexist:"unclear"},{targets:["ok",1]},{coexist:"no"}])
    expect(()=>check(patch)).toThrow();
  for(const patch of [{coexist:"yes"},{coexist:"unclear"},{choice:"open"},{choice:"unclear"},{targets:["",""]}])
    expect(()=>readAdvice(JSON.stringify({...vote,...patch}),material)).toThrow();
});

test("a category mistake or an unsupported pair of bare names cannot establish incompatibility",()=>{
  function voteOn(q:string,a:string,r:string,b:string) {
    return readAdvice(JSON.stringify({...vote,quotes:[q,a,r,b]}),JSON.stringify([
      {question:q,answers:[a]},{question:r,answers:[b]}]));
  }
  expect(()=>voteOn("Name a mammal","Otter","Give a mammal","Hare")).toThrow();
  expect(()=>voteOn("Gate v1","123","Gate v2","456")).toThrow();
  expect(voteOn("Admission allowed?","Да","May we enter?","No").kind).toBe("conflict");
  expect(()=>voteOn("Code of Nova?","Луна","Site named Luna?","Нова")).toThrow();
});

test("numerical evidence vetoes an impossible vote without inferring the goal",()=>{
  function check(label:"D"|"C",x:string,y:string) {
    const question="What size?";
    const obj={...vote,label,answers:label==="D"?"equivalent":"exclusive",coexist:label==="D"?"yes":"no",quotes:[question,x,question,y]};
    return readAdvice(JSON.stringify(obj),JSON.stringify([x,y].map(a=>({question,answers:[a]}))));
  }
  expect(check("D","0.8 m","80 см").kind).toBe("duplicate");
  expect(check("C","0.8 m","8 cm").kind).toBe("conflict");
  expect(()=>check("D","0.8 m","8 cm")).toThrow();
  expect(()=>check("C","2000 ms","2 s")).toThrow();
  expect(()=>check("D","20 MB","20 Mb")).toThrow();
  expect(()=>check("D","30 mg","30 ml")).toThrow();
  expect(()=>check("C","1,000 m","1 km")).toThrow();
  expect(()=>check("D","12 kg","12 m")).toThrow();
});

test("unit equality is exact across decimal scales, locale forms and written simple fractions",async()=>{
  const {contradictsQuantities:veto}=await import("./pairEvidence");
  for(const [a,b] of [["six millimetres","0.6 cm"],["три килограмма","3000 g"],["half a metre","500 mm"],["0.25 kg","четверть килограмма"],["0,005 seconds","5 мс"],["-0 m","0 mm"]]){
    expect(veto("D",a,b)).toBe(false);
    expect(veto("C",a,b)).toBe(true);
    expect(veto("C",b,a)).toBe(true);
  }
  expect(veto("D","Ten centimetres.","1 metre.")).toBe(true);
  expect(veto("D","Половина килограмма.","400 grams.")).toBe(true);
  expect(veto("D","0.00013 km","13 mm")).toBe(true);
  expect(veto("C","1 widget","one widget")).toBe(false);
  expect(veto("C","The delay was 2 s","2 s")).toBe(false);
});

test("advice cannot override exercise alternatives or a declared vocabulary direction",()=>{
  const question="What is the port for Atlas?";
  const pair=(a:string[],b:string[],directions?:string[])=>JSON.stringify([a,b].map((answers,i)=>({
    question,answers,vocabulary:directions && {direction:directions[i],language:"en",translationLanguage:"ru"},
  })));
  const decide=(label:string,a:string[],b:string[],directions?:string[])=>readAdvice(JSON.stringify({
    ...vote,label,answers:label==="C"?"exclusive":"equivalent",coexist:label==="C"?"no":"yes",
    quotes:[question,a[0],question,b[0]],
  }),pair(a,b,directions)).kind;
  expect(()=>decide("C",["80","443"],["443","8080"])).toThrow();
  expect(()=>decide("D",["80","443"],["80"])).toThrow();
  expect(()=>decide("D",["80"],["80"],["forward","reverse"])).toThrow();
  expect(()=>decide("C",["1 s","2 s"],["2000 ms"])).toThrow();
  expect(decide("D",["80","443"],["443","80"])).toBe("duplicate");
  expect(decide("C",["80"],["443"])).toBe("conflict");
});

test("one-letter local decisions honor the same vetoes and may still abstain",()=>{
  const question="What is the permitted duration?";
  const cards=[{question,answers:["1 s","2 s"]},{question,answers:["2000 ms"]}];
  expect(()=>checkedPairVote(" C ",cards)).toThrow();
  expect(()=>checkedPairVote("D",cards)).toThrow();
  expect(checkedPairVote("R",cards)).toBe("related");
  const inverse=[{question:"Who painted Map B?",answers:["Ada"]},{question:"What did Ada paint?",answers:["Map B"]}];
  expect(()=>checkedPairVote("D",inverse)).toThrow();
  expect(checkedPairVote("U",inverse)).toBe("unrelated");
});
