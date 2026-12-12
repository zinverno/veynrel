import { describe, expect, it } from "vitest";
import { createRecallCandidate } from "../domain/identity";
import { exerciseLine } from "../domain/exercise";
import { parseMarkdownFlashcards } from "../parser/markdownFlashcards";
import { exportTable, inspectTable, MAX_IMPORT_BYTES, MAX_RECORDS, type Mapping } from "./table";

const csv:Mapping={mode:"csv",delimiter:",",header:false,swap:false};
const anki:Mapping={...csv,mode:"anki",delimiter:"\t"};
const format:Mapping={...csv,mode:"veynrel"};
const word = {id:"word",term:"bank",language:"en",translationLanguage:"ru",exact:true,
  senses:[{id:"s1",hint:"money",example:"A bank note",answers:["банк","кредитная организация"],direction:"both"},
    {id:"s2",hint:"river",answers:["берег"],direction:"forward"}]};
const parse = (content:string)=>parseMarkdownFlashcards("Test.md",content);

describe("portable text",()=>{
  it("maps UTF-8 BOM, semicolons, quoted separators, escapes and CRLF, and reports text transformations",async()=>{
    const table=await inspectTable('\uFEFFFront;Back\r\n"one;""two""";"a\r\nb"\r\n  عربي ;かな\r\n',{...csv,header:true,delimiter:";",swap:true},[]);
    expect(table.rows.map(r=>[r.line,r.normalized])).toEqual([[2,true],[4,true]]);
    const parsed=await parse(table.content);
    expect(parsed.complete).toBe(true);
    expect(parsed.cards.map(c=>[c.question,c.answer])).toEqual([["a b",'one;"two"'],["かな","عربي"]]);
  });
  it("accepts explicit Basic text and refuses unsupported Anki options, HTML, archives, schedules, links and sound",async()=>{
    const ok=await inspectTable("#separator:tab\n#html:false\n#columns:Front\tBack\n2+2\t4\n",anki,[]);
    expect(ok.rows[0].line).toBe(4);
    expect(ok.count).toBe(1);
    for (const raw of ["#html:true\nQ\tA","#guid column:1\n1\tQ\tA","#deck:Private\nQ\tA","Q\tA\t21d","#columns:Interval\tFront\n4\tQ","PK\u0003\u0004x\ty"]) {
      await expect(inspectTable(raw,anki,[])).rejects.toThrow();
    }
    for (const back of ["[sound:a.mp3]","{{c1::x}}","<img src=x>","[[private]]","[click](https://bad)","\u202eevil"]) {
      const bad=await inspectTable("Q\t"+back,anki,[]);
      expect(bad.rows[0].problem).toBe("media");
      expect(bad.count).toBe(0);
    }
    const hidden=await inspectTable('veynrel-v1,record\npair,"{""tags"":[],""value"":{""front"":""Q"",""back"":""\\u003cimg src=x>""}}"',format,[]);
    expect(hidden.rows[0].problem).toBe("media");
  });
  it("rejects malformed, oversized or unmapped rows and enforces combined archive and direction capacity",async()=>{
    for (const raw of ['Q,"oops','Q,"ok"x','Q,a"b',"a,b,c","a\0,b","x".repeat(MAX_IMPORT_BYTES)+",a","Q,A\n".repeat(MAX_RECORDS+1)]) {
      await expect(inspectTable(raw,csv,[])).rejects.toThrow();
    }
    await expect(inspectTable("due,question\n1d,q",{...csv,header:true},[])).rejects.toThrow("schema");
    const initial=createRecallCandidate({path:"A.md",question:"old",answer:"old"});
    await expect(inspectTable(JSON.stringify(word),{...csv,mode:"word"},Array.from({length:9998},()=>initial))).rejects.toThrow("capacity");
    await expect(inspectTable("q,a",csv,[],undefined,32*1024*1024-2)).rejects.toThrow("capacity");
    await expect(inspectTable("q,a",csv,[],AbortSignal.abort())).rejects.toMatchObject({name:"AbortError"});
  });
  it("detects repeated and changed answers in the same file and across renamed and archived sources",async()=>{
    const initial=createRecallCandidate({path:"Moved.md",sourceKey:"Original.md",question:"déjà",answer:"yes"});
    const input=await inspectTable("de\u0301ja\u0300,yes\ndéjà,no\nnew,a\nnew,b\nnew,a",csv,[initial]);
    expect(input.rows.map(r=>r.problem)).toEqual(["repeat","conflict",undefined,"conflict","repeat"]);
    expect(input.rows[0].path).toBe("Moved.md");
    const prior=(await inspectTable(JSON.stringify(word),{...csv,mode:"word"},[])).rows[0].cards;
    const changed={...word,term:"changed"};
    expect((await inspectTable(JSON.stringify(changed),{...csv,mode:"word"},prior)).rows[0].problem).toBe("conflict");
  });
  it("requires an explicit selection to omit a collision and never counts a header as a card",async()=>{
    const raw='Front,Back\nA,B\nA,C\n"D\nE",F';
    await expect(inspectTable(raw,csv,[])).rejects.toThrow("schema");
    const plan=await inspectTable(raw,{...csv,header:true,include:[3,4]},[]);
    expect(plan.excluded).toBe(1);
    expect(plan.rows.map(r=>r.line)).toEqual([3,4]);
    expect((await parse(plan.content)).cards.map(c=>c.answer)).toEqual(["C","F"]);
    for (const include of [[1],[5],[2,2],[],[0],[NaN]]) await expect(inspectTable(raw,{...csv,header:true,include},[])).rejects.toThrow("schema");
  });
  it("round-trips approved fields, tags and direction while excluding source paths, schedules and spreadsheet formulas",async()=>{
    const words=(await parse((await inspectTable(JSON.stringify(word),{...csv,mode:"word"},[])).content)).cards;
    const exercises=(await parse("## Flashcards\n"+exerciseLine({type:"typed",prompt:"A::B?",answers:["C","D"],example:"example"}))).cards;
    const cards=[...words,...exercises,createRecallCandidate({path:"Secret.md",question:"=1+1",answer:"+SUM(A1);=2+2",studyTags:["flashcards/topic"]}),
      createRecallCandidate({path:"Old.md",question:"day",answer:"день",kind:"vocabulary",studyTags:["flashcards/lang"],
        vocabulary:{direction:"forward",language:"en",translationLanguage:"ru"}})];
    const text=exportTable(cards);
    expect(text).not.toContain("Secret.md");
    expect(text).not.toContain("schedule");
    expect(text).not.toContain(";=");
    for (const row of text.trim().split("\r\n").slice(1)) expect(row).toMatch(/^(?:pair|word|exercise),"\{/u);
    const plan=await inspectTable(text,format,[]);
    expect(plan.count).toBe(cards.length);
    const parsed=await parse(plan.content);
    expect(parsed.complete).toBe(true);
    expect(parsed.cards).toEqual(cards.map(c=>createRecallCandidate({...c,path:"Test.md",sourceKey:"Test.md"})));
    expect((await inspectTable(text,format,parsed.cards)).rows.every(r=>r.problem==="repeat")).toBe(true);
  });
  it("rejects untrusted schema extensions and keeps syntax inert in the generated note",async()=>{
    const malformed='veynrel-v1,record\npair,"{""tags"":[],""value"":{""front"":""q"",""back"":""a"",""schedule"":{}}}"';
    expect((await inspectTable(malformed,format,[])).rows[0].problem).toBe("record");
    const special='Q,100% #x ![private] and < 5';
    const result=await inspectTable(special,csv,[]);
    expect(result.content).not.toMatch(/!\[|<|%|#x/u);
    expect((await parse(result.content)).cards[0].answer).toBe(special.slice(2));
  });
});
