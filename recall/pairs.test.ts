import { cardNeighbors } from "./transient";
import {expect, test} from "vitest";
import {classifyPair, explainPair, pairMaterial, pairVote, visitPairs} from "./pairs";
import {qualityPairs, reviewNeighbors, sourceLeads} from "./quality";
import {exerciseLine, EXERCISE} from "./domain/exercise";
import {WORD,wordCards} from "./domain/word";
import {createRecallCandidate} from "./domain/identity";
import type {RecallCard} from "./domain/card";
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

test("a shared answer cannot replace evidence for the same study goal",()=>{
  const a=card("Fuel source?","Water"),b=card("Boiling test liquid?","Water");
  expect(explainPair(a,b)).toEqual({kind:"unrelated",basis:"goal",shared:[]});
});

test.each([
  ["What is the timeout for queue Aspen?","1.005 seconds","Для Aspen какой таймаут очереди?","1005 мс","duplicate","quantity"],
  ["At what speed does R67 run?","140 km/h","Скорость поезда R67?","100 km/h","conflict","quantity"],
  ["Which port receives TLS requests on Oak?","5001","For Oak, what is the TLS port?","6000","conflict","quantity"],
  ["Can the user see the dashboard?","Yes","Is the dashboard visible to the user?","No","conflict","polarity"],
  ["Name the capital of Italy.","Rome","What is Italy's capital?","The capital is Rome.","duplicate","answer"],
  ["Is offline mode disabled?","Yes","Is offline mode disabled?","Disabled","duplicate","polarity"],
  ["Is offline mode disabled?","No","Is offline mode disabled?","Disabled","conflict","polarity"],
  ["Кто написал роман «Парус»?","Иван Орлов","Автор романа «Парус»?","Иван Орлов","duplicate","answer"],
])("a paraphrase keeps separate question and answer evidence for %s", (q,a,r,b,kind,basis)=>{
  const left=card(q,a),right=card(r,b);
  for(const [x,y] of [[left,right],[right,left]]){
    const reason=explainPair(x,y);
    expect(reason.kind).toBe(kind);
    expect(reason.basis).toBe(basis);
    expect(reason.shared.length).toBeGreaterThan(0);
    expect(reason.shared.length).toBeLessThanOrEqual(6);
  }
});

test.each([
  ["What is the speed limit for Atlas in dry weather?","60 km/h","On Atlas what is the speed limit in wet weather?","80 km/h"],
  ["What is the speed limit for Atlas?","60 km/h","On Atlas what is the speed limit in wet weather?","80 km/h"],
  ["How much does ticket X for children cost?","5 EUR","Ticket X, how much is it for adults?","10 EUR"],
  ["What powers the feed from alpha to beta?","nylon","What powers feed from beta to alpha?","nylon"],
  ["Which client authorizes the server?","Azure","Which server authorizes the client?","Azure"],
  ["Is the time trial compulsory if the test is passed?","Yes","If the test is failed, is the time trial compulsory?","No"],
  ["When is the Atlas channel ready?","October","Where is the Atlas channel ready?","October"],
  ["Can members edit a record?","Yes","Can members edit a record anonymously?","No"],
  ["Какая норма времени у ребёнка на экзамене?","15 минут","Норма времени на экзамене для взрослых?","25 минут"],
  ["Что видят пользователи при включённом фильтре?","Все","Что видят пользователи при выключенном фильтре?","Все"],
  ["Срок хранения у Mercury v2?","10 дней","Срок хранения у Mercury v3?","30 дней"],
  ["Which files can I sign?","Local only","Which files can I not sign?","Local only"],
  ["Name one prime number.","17","Name one prime number.","31"],
  ["What is the capital of Bavaria?","Мюнхен","What is the capital of Bavaria?","Munich"],
  ["Archive size?","8 MB","Archive size?","8 Mb"],
  ["How long?","2 ms or more","How long?","5 ms"],
  ["Forecast?","In 2020","Forecast?","By 2021, if approved"],
  ["Time limit?","1,000 ms","Time limit?","1 second"],
  ["Time limit?","1-3 days","Time limit?","2 days"],
  ["Release tag?","v1.1","Release tag?","v1.10"],
  ["Activation?","Yes, in May","Activation?","No, in June"],
])("abstains across scopes, alternatives and ambiguity for %s", (q,a,r,b)=>{
  const left=card(q,a),right=card(r,b);
  expect(["related","unrelated"]).toContain(classifyPair(left,right));
  expect(classifyPair(right,left)).toBe(classifyPair(left,right));
});

test("directional words share neither internal identifiers nor example text with a model",()=>{
  const words=(exact:boolean,answer:string)=>wordCards("secret-note.md",{
    id:"secret-entry",language:"en",translationLanguage:"tr",term:"light",exact,
    senses:[{id:"secret-sense",hint:"noun",answers:[answer],example:"private example",direction:"both"}],
  },[]).map(c=>({...card("Example","Answer"),...c}));
  const [a,r]=words(false,"IŞIK"),[b]=words(false,"ışık");
  expect(classifyPair(a,b)).toBe("duplicate");
  expect(classifyPair(a,r)).toBe("unrelated");
  expect(classifyPair(words(true,"IŞIK")[0],words(true,"ışık")[0])).not.toBe("duplicate");
  const material=pairMaterial([a,r]);
  expect(material).toContain("noun");
  expect(material).not.toMatch(/secret|private|veynrel|\.md/u);
  expect(()=>pairMaterial([card(WORD+"broken",WORD+"private"),a])).toThrow("Invalid exercise");
  expect(()=>pairMaterial([card(EXERCISE+"broken","unexpected"),a])).toThrow("Invalid exercise");
});

test("quantity postings retrieve compatible units without asserting identical goals",async()=>{
  const one=card("Unrelated monitor?","1.005 seconds");
  const two=card("Other task?","1005 ms");
  const results=await reviewNeighbors(one,[one,two],new AbortController().signal);
  expect(results.map(x=>x.kind)).toEqual(["candidate"]);
});

test("cross-script leads and rare terms recover candidates without changing their verdict",async()=>{
  const cards=[card("What mineral forms the inlay?","Malachite"),card("Чем украшена крышка?","Малахит","Second.md")];
  const leads=await reviewNeighbors(cards[0],cards,new AbortController().signal);
  expect(leads[0]?.cards).toEqual(cards);
  expect(leads[0]?.kind).toBe("candidate");
  expect(await qualityPairs(cards,new AbortController().signal)).toEqual([]);
});

test("focus preserves either direction and makes the long tail available without duplicate suggestions",async()=>{
  const cards=Array.from({length:10},(_,i)=>card("Reading room policy section "+i+"?","See chapter "+i,i+".md"));
  const signal=new AbortController().signal;
  const seed=cards.at(-1)!;
  const items=await reviewNeighbors(seed,cards,signal);
  expect(items.length).toBeGreaterThan(2);
  expect(items.some(f=>!f.priority)).toBe(true);
  const peer=items.find(f=>!f.priority)!.cards[1];
  const leads=sourceLeads(seed,cards,[{path:peer.path,score:0.93}]);
  const focused=await reviewNeighbors(seed,cards,signal,leads[0]);
  expect(focused[0]).toMatchObject({priority:true,cards:[seed,peer],score:.93});
  expect(new Set(focused.map(f=>f.cards[1])).size).toBe(items.length);
  expect(focused.find(f=>f.cards[1]===peer)?.kind).toBe(items.find(f=>f.cards[1]===peer)?.kind);
  const reverse=await reviewNeighbors(peer,cards,signal);
  expect(reverse.find(f=>f.cards[1]===seed)?.priority).toBe(false);
  const other=card("Независимый вопрос?","Совет","Note.md");
  const extra=sourceLeads(seed,[seed,other],[{path:other.path,score:.85}])[0];
  expect(await reviewNeighbors(seed,[seed,other],signal,extra)).toEqual([{...extra,priority:true}]);
  expect(await reviewNeighbors(seed,cards,signal,extra)).toEqual(items);
});

test.each([0,5])("priority from either direction keeps distinct results within the limit, seed %i",async seed=>{
  const cards:RecallCard[]=Array.from({length:118},(_,i)=>card("Which example is allowed?","Section "+i,i+".md"));
  const signal=new AbortController().signal;
  const first=new Set<number>(),all=new Set<number>();
  await visitPairs(cards,signal,(i,j,_kind,_exact,promote)=>{
    if(i!==seed && j!==seed)return;
    const peer=i===seed ? j : i;
    all.add(peer);
    if(promote)first.add(peer);
  });
  const result=await reviewNeighbors(cards[seed],cards,signal);
  expect(all.size).toBe(117);
  expect(result).toHaveLength(100);
  expect(result.map(f=>cards.indexOf(f.cards[1]))).toEqual([...new Set([...first,...all])].slice(0,100));
});

test("deep review expands dense evidence while retaining quick findings and the same manual verdicts",async()=>{
  const cards=Array.from({length:10},(_,i)=>card("Reading room policy section "+i+"?","See chapter "+i,i+".md"));
  const signal=new AbortController().signal;
  const seed=cards.at(-1)!;
  const fast=await reviewNeighbors(seed,cards,signal);
  const expanded=await reviewNeighbors(seed,cards,signal,undefined,true);
  expect(expanded.filter(v=>v.priority).length).toBeGreaterThan(fast.filter(v=>v.priority).length);
  for(const item of fast)expect(expanded.find(v=>v.cards[1]===item.cards[1])).toMatchObject({
    kind:item.kind,...item.priority?{priority:true}:{}
  });
  const sparse=[card("What gas?", "Neon"),card("Тип облака?", "Перистое")];
  expect(await reviewNeighbors(sparse[0],sparse,signal,undefined,true)).toMatchObject([{kind:"candidate",priority:true}]);
  const peers=cards.slice(0,3).map(c=>({...c,path:"Other.md"}));
  const lead=sourceLeads(seed,[seed,...peers],[{path:"Other.md",score:.7}])[0];
  const items=await reviewNeighbors(seed,[seed,...peers],signal,lead,true);
  expect(items.map(f=>f.score)).toEqual([.7,.7,.7]);
});

test("ephemeral card vectors surface peers inside one note without labeling by cosine", () => {
  const cards=[card("What gas?", "Neon"),card("Тип облака?", "Перистое"),card("How many?", "Six")];
  const vectors=[[1,0],[1,0],[0,1]].map(row=>new Float32Array(row));
  const neighbors=cardNeighbors(cards,vectors);
  expect(neighbors(0)[0]).toMatchObject({kind:"candidate",cards:cards.slice(0,2)});
  expect(()=>cardNeighbors(cards,vectors.slice(1))).toThrow();
  vectors[1][0]=NaN;
  expect(()=>cardNeighbors(cards,vectors)).toThrow();
});

test("temporary review preserves the full queue and expands ties and compact sets", () => {
  const cards = Array.from({length: 33}, (_, i) => card("Where is location " + i + "?", "North"));
  const v = cards.map((_, i) => new Float32Array(i < 7 ? [1, 0] : [0, 1]));
  const list = cardNeighbors(cards, v)(0);
  expect(list.map(f => f.priority)).toEqual([true, true, true, true, true, true, false, false]);
  expect(list.map(f => f.cards[1])).toEqual(cards.slice(1, 9));
  expect(cardNeighbors(cards.slice(0, 32), v.slice(0, 32))(0).every(f => f.priority)).toBe(true);
  v.fill(new Float32Array([0, 1]), 1);
  v[1] = v[0];
  expect(cardNeighbors(cards, v)(0).filter(f => f.priority)).toHaveLength(5);
});
