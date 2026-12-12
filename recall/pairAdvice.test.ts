import {expect,test} from "vitest";
import {readAdvice} from "./pairAdvice";
import {readDrafts} from "./authoring";
const material=JSON.stringify([{question:"Port v1?",answers:["Three"]},{question:"Port v1?",answers:["Five"]}]);
const vote={label:"C",goal:"same",scope:"same",answers:"exclusive",quotes:["Port v1","Three","v1","Five"]};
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
