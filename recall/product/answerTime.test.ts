import {test,expect} from "vitest";
import {AnswerTime} from "./answerTime";
import {addUsage,emptyMemory,remaining} from "../store/memory";
import {RecallStore} from "../store/recallStore";
import {candidate,request,memoryStorage} from "../testSupport";

test("answer time excludes blur and pause, clamps inactivity, stops at reveal and leaves unobserved grades unknown",()=>{
  let t=10;
  const timer=new AnswerTime(()=>t);
  expect(timer.finish()).toBeUndefined();
  timer.pulse(true); t+=11000; timer.pulse(false);
  t+=600000; timer.pulse(true); t+=52000; timer.pulse(true);
  t+=800;expect(timer.finish()).toBe(41800); t+=1200; expect(timer.finish()).toBe(41800);
});
test("daily active time is separate from due dates, undo and UTC rollover",async()=>{
  const owner=new RecallStore(memoryStorage());
  await owner.load();await owner.reconcile(request([candidate()]));
  await owner.configure({...owner.policy(),dailyMinutes:1},[],owner.getRevision());
  await owner.reviewCard(candidate().id,"good",200,{activeMs:60000});
  expect(owner.availability(201).timeMs).toBe(0);
  expect(owner.availability(86400001).timeMs).toBe(60000);
  const grade=owner.lastEvent()!;
  await owner.undo(grade.id,250);
  expect(owner.availability(251).timeMs).toBe(60000);
  expect(addUsage(addUsage(undefined,grade),owner.lastEvent()!,grade).activeMs).toBe(0);
  expect(remaining(emptyMemory(),200).timeMs).toBeUndefined();
});
