import {expect, test} from "vitest";
import {classifyPair, pairMaterial, pairVote, visitPairs} from "./pairs";
import {qualityPairs, reviewNeighbors, sourceLeads} from "./quality";
import {exerciseLine, EXERCISE} from "./domain/exercise";
import {createRecallCandidate} from "./domain/identity";
import {createInitialSchedule} from "./scheduler/fsrs6";

function card(question:string,answer:string,path="Lesson.md"){
  return {...createRecallCandidate({path,question,answer}),state:"active" as const,firstSeenAt:1,lastSeenAt:1,schedule:createInitialSchedule(1)};
}
test.each([
  ["What is the timeout for Atlas?","2 seconds","Atlas timeout?","2000 ms","duplicate"],
  ["Таймаут для Sigma?","1 минута","What is the timeout for Sigma?","59 seconds","conflict"],
  ["Доступ разрешен?","Разрешен","Доступ разрешен?","Запрещен","conflict"],
  ["Policy?","It is allowed","Policy?","It is not allowed","conflict"],
  ["State?","It is not available","State?","It is not not available","related"],
  ["Result?","-3","Result?","3","conflict"],
  ["Height?","3 cm","Height?","3 km","related"],
  ["Which number is possible?","1","Which number is possible?","2","related"],
  ["State in v1?","Yes","State in v2?","No","related"],
  ["Allowed if in group A?","Yes","Allowed if in group B?","No","related"],
  ["Direction from A to B?","Left","Direction from B to A?","Left","related"],
  ["Name a bird?","Crane","Name a bird?","Swan","related"],
  ["Build limit?","1 MB","Build limit?","1 Mb","related"],
  ["Current release?","1.10","Current release?","1.1","related"],
  ["When?","2012","When?","Early in 2012","related"],
])("compare both orders for %s / %s", (q,a,r,b,kind)=>{
  expect(classifyPair(card(q,a),card(r,b))).toBe(kind);
  expect(classifyPair(card(r,b),card(q,a))).toBe(kind);
});

test("directions and alternative sets survive comparison",()=>{
  const base={...card("X","Y"),kind:"vocabulary" as const};
  const vocab={language:"en",translationLanguage:"ru"};
  expect(classifyPair({...base,vocabulary:{...vocab,direction:"reverse"}},{...base,vocabulary:{...vocab,direction:"forward"}})).toBe("unrelated");
  const typed=(answers:string[])=>card(EXERCISE+"prompt",exerciseLine({type:"typed",prompt:"A synonym?",answers}));
  expect(classifyPair(typed(["boat","ship"]),typed(["ship"]))).toBe("related");
  expect(classifyPair(typed(["boat","ship"]),typed(["ship","boat"]))).toBe("duplicate");
  expect(pairMaterial([typed(["boat","ship"]),card("Q","A")])).not.toContain("Lesson.md");
  for (const raw of ["D or R","", "C\\nD","D.","<D>"]) expect(()=>pairVote(raw)).toThrow();
});

test("semantic reranking considers later peers without making a decision",()=>{
  const seed=card("Clock timeout?","20 seconds");
  const peers=Array.from({length:6},(_,i)=>card("Day "+i,"Other","Other.md"));
  const match=card("Timeout for clock?","20000 ms","Other.md");
  const leads=sourceLeads(seed,[...peers,match],[{path:"Other.md",score:0.99}]);
  expect(leads[0].kind).toBe("similar");
  expect(leads[0].cards[1]).toBe(match);
});

test("a late match survives a common posting and many early review leads",async()=>{
  const cards=Array.from({length:130},(_,i)=>card("Topic shared reading chapter "+i,"Unit "+i));
  cards.push(card("Topic shared reading chapter 129","Unit 129","Other.md"));
  const signal=new AbortController().signal;
  const counts=cards.map(()=>0);
  await visitPairs(cards,signal,i=>{counts[i]++;});
  expect(Math.max(...counts)).toBeLessThanOrEqual(12);
  const hits=await qualityPairs(cards,signal);
  expect(hits[0].kind).toBe("duplicate");
  expect(hits[0].cards).toContain(cards.at(-1));
  expect(hits.length).toBeLessThanOrEqual(100);
});

test("selected review exposes a low overlap neighbor without asserting a decision", async()=>{
  const seed=card("Nearest planet?","Mercury"),peer=card("First world in solar order?","Mercury","Second.md");
  const cards=[seed,peer],ac=new AbortController();
  expect(await qualityPairs(cards,ac.signal)).toEqual([]);
  const leads=await reviewNeighbors(seed,cards,ac.signal);
  expect(leads).toHaveLength(1);
  expect(leads[0].kind).toBe("candidate");
  expect(leads[0].cards).toEqual(cards);
  await expect(reviewNeighbors(card("Unknown","Unknown"),cards,ac.signal)).rejects.toThrow();
  ac.abort();
  await expect(reviewNeighbors(seed,cards,ac.signal)).rejects.toThrow();
});
