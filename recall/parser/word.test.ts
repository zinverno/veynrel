import { describe, expect, it } from "vitest";
import { exerciseOf, matchesAnswer } from "../domain/exercise";
import { readWord, WORD, type Word } from "../domain/word";
import { parseMarkdownFlashcards } from "./markdownFlashcards";
import { memoryStorage } from "../testSupport";
import { RecallStore } from "../store/recallStore";
import { sourceLine, WORD_TAG } from "./portable";

const word: Word = {
  id:"bank", term:"bank", forms:["banking institution"], language:"en", translationLanguage:"ru", exact:false,
  senses:[
    { id:"finance",hint:"money",answers:["банк","кредитная организация"],example:"The bank opened early.",direction:"both" },
    { id:"river",hint:"river",answers:["берег"],direction:"forward" }
  ],
};
const line = (word: Word) => sourceLine({type:"word",value:word,tags:[WORD_TAG]});
const base = "## Flashcards\r\nQ::A\r\n";
const parse = (input: Word) => parseMarkdownFlashcards("W.md",base+line(input));

describe("multisense vocabulary", () => {
  it("creates typed exercises per sense and direction without exposing answers before reveal",async()=>{
    const result = await parse(word);
    expect(result.complete).toBe(true);
    const [,front,back,river] = result.cards;
    expect(new Set(result.cards.map(c=>c.id)).size).toBe(4);
    expect(front.question).not.toContain("банк");
    expect(front.vocabulary?.direction).toBe("forward");
    expect(back.vocabulary?.direction).toBe("reverse");
    expect(exerciseOf(front)).toMatchObject({prompt:"bank · money",example:"The bank opened early."});
    expect(matchesAnswer(exerciseOf(front)!," КРЕДИТНАЯ   ОРГАНИЗАЦИЯ ")).toBe(true);
    expect(matchesAnswer(exerciseOf(back)!,"BANKING INSTITUTION")).toBe(true);
    expect(matchesAnswer(exerciseOf(river)!,"банк")).toBe(false);
  });
  it("does not re-key preserved directions, sibling senses, legacy cards or re-ordered fields",async()=>{
    const old = await parse(word);
    const reordered = await parse({...word,senses:[{...word.senses[1],direction:"both"},word.senses[0]]});
    expect(reordered.cards.map(c=>c.id)).toEqual(expect.arrayContaining(old.cards.map(c=>c.id)));
    expect(reordered.cards.length).toBe(old.cards.length+1);
    const only = await parse({...word,senses:[{...word.senses[0],direction:"forward"}]});
    expect(only.cards.map(c=>c.id)).toEqual(old.cards.slice(0,2).map(c=>c.id));
    const path = "Old.md";
    const source = "---\nveynrel-recall: vocabulary\n---\n## Vocabulary\nbank::банк\n";
    const decode = () => ({"veynrel-recall":"vocabulary","recall-language":"en","recall-translation-language":"ru","recall-direction":"both",tags:["flashcards/en"]});
    const oldDictionary = await parseMarkdownFlashcards(path,source,undefined,decode);
    const extended = await parseMarkdownFlashcards(path,source+line(word),undefined,decode);
    expect(extended.complete).toBe(true);
    expect(extended.cards.slice(0,2)).toEqual(oldDictionary.cards);
    expect(extended.cards[2].studyTags).toEqual(["flashcards/en"]);
    const mismatch = await parseMarkdownFlashcards(path,source+line({...word,language:"fr"}),undefined,decode);
    expect(mismatch.complete).toBe(false);
    expect(mismatch.cards).toEqual(oldDictionary.cards);
  });
  it("keeps graded old cards and sibling directions independent through reorder, disable and restart",async()=>{
    const disk=memoryStorage();
    const store=new RecallStore(disk);
    await store.load();
    const before=(await parse(word)).cards;
    await store.reconcileNote("W.md",before,true,100);
    await store.reviewCard(before[0].id,"good",200);
    await store.reviewCard(before[1].id,"easy",201);
    await store.reviewCard(before[2].id,"again",202);
    const saved=store.listCards().map(c=>[c.id,c.schedule]);
    const changed=await parse({...word,senses:[word.senses[1],{...word.senses[0],direction:"forward"}]});
    await store.reconcileNote("W.md",changed.cards,changed.complete,300);
    expect(store.getCard(before[2].id)?.state).toBe("retired");
    expect(store.getCard(before[1].id)?.state).toBe("active");
    const restart=new RecallStore(disk);
    await restart.load();
    await restart.reconcileNote("W.md",before,true,400);
    expect(restart.listCards().map(c=>[c.id,c.schedule])).toEqual(saved);
    expect(restart.getCard(before[1].id)?.schedule).not.toEqual(restart.getCard(before[2].id)?.schedule);
  });
  it("matches within the answer locale and never strips accents, marks or punctuation",async()=>{
    const tr = {...word,term:"IŞIK",forms:[],language:"tr",translationLanguage:"ar",senses:[{...word.senses[0],answers:["ضوء"]}]};
    const [,front,back] = (await parse(tr)).cards;
    expect(matchesAnswer(exerciseOf(front)!,"ضوء")).toBe(true);
    expect(matchesAnswer(exerciseOf(front)!,"ضَوْء")).toBe(false);
    expect(matchesAnswer(exerciseOf(back)!,"ışık")).toBe(true);
    expect(matchesAnswer(exerciseOf(back)!,"işik")).toBe(false);
    const exact = exerciseOf((await parse({...tr,term:"Été !",language:"fr",exact:true})).cards[2])!;
    expect(matchesAnswer(exact,"E\u0301te\u0301 !")).toBe(true);
    for (const bad of ["Ete !","été !","Été","Été  !"]) expect(matchesAnswer(exact,bad)).toBe(false);
  });
  it("rejects malformed entries before deriving any partial directions",async()=>{
    for (const changes of [{senses:[]},{forms:["BANK"]},{language:"x1"},{study:"now"},
      {senses:[word.senses[0],{...word.senses[1],id:"finance"}]},{senses:[{...word.senses[0],answers:["ё","Ё"]}]},
      {senses:[{...word.senses[0],direction:"other"}]},{senses:[{...word.senses[0],answers:[]}]}]) {
      const bad = {...word,...changes};
      expect(()=>readWord(bad)).toThrow();
      const result = await parseMarkdownFlashcards("W.md",base+WORD+JSON.stringify(bad));
      expect(result.complete).toBe(false);
      expect(result.cards).toHaveLength(1);
    }
    const duplicate = await parseMarkdownFlashcards("W.md",base+line(word)+"\n"+line({...word,term:"new"}));
    expect(duplicate.complete).toBe(false);
    expect(duplicate.cards).toHaveLength(4);
  });
});
