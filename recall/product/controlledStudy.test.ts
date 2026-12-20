import {test,expect} from "vitest";
import {productFixture,cardsPath} from "./testSupport";

async function setup(){
  const f=productFixture();
  Object.assign(f.adapter,{process:async (path:string,fn:(v:string)=>string)=>{
    const next=fn(f.files.get(path)!);f.files.set(path,next);return next;
  }});
  const p=f.product;
  await p.initialize(); await p.refreshCards();
  await p.enableJournal(p.history().revision);
  expect(p.history().journal.segmented).toBe(true);
  await p.startSession(); f.time(200);p.revealAnswer();await p.rate("easy");p.endSession();
  return {...f,p};
}

test("schedule preview, single-use acceptance and reversible policy leave ratings intact",async()=>{
  const {p,files}=await setup();
  const first=p.history(), bytes=files.get(cardsPath);
  const target={...first.memory.policy,retention:.75};
  const plan=await p.previewDates(target,first.revision,false);
  expect(plan.changes.length).toBe(1);
  expect(files.get(cardsPath)).toBe(bytes);
  const {before,after}=plan.changes[0];
  expect(after.dueAt).toBeGreaterThan(before.dueAt);
  await p.confirmDates(plan.id);
  expect(p.library()[0].schedule).toEqual(after);
  expect(p.history().memory.policy).toEqual(target);
  expect(p.history().journal.events).toBe(1);
  const saved=files.get(cardsPath);
  await p.confirmDates(plan.id);
  expect(files.get(cardsPath)).toBe(saved);
  const inverse=await p.previewDates(target,p.history().revision,true);
  await p.confirmDates(inverse.id);
  expect(p.library()[0].schedule).toEqual(before);
  expect(p.history().memory.policy).toEqual(first.memory.policy);
  expect((await p.fullHistory()).adjustments.length).toBe(2);
});

test("changes between preview and confirmation block writes even without a new inventory",async()=>{
  const {p,files,note}=await setup();
  const old=files.get(cardsPath), h=p.history();
  const plan=await p.previewDates({...h.memory.policy,retention:.75},h.revision,false);
  note.stat.mtime++;
  await p.confirmDates(plan.id);
  expect(p.getSnapshot().error).toBe("review");
  expect(files.get(cardsPath)).toBe(old);
  expect(p.history().revision).toBe(h.revision);
});
