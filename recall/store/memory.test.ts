import { test, expect } from "vitest";
import { candidate, memoryStorage, request } from "../testSupport";
import { RecallStore } from "./recallStore";
import { completed, previewHistory, remaining } from "./memory";
import { decodeRecall } from "./codec";
import { rateSchedule } from "../scheduler/fsrs6";
import { DEFAULT_STUDY } from "../scheduler/policy";

async function setup() {
  const storage = memoryStorage(), store = new RecallStore(storage);
  await store.load(); await store.reconcile(request([candidate()]));
  return { storage,store,id:candidate().id };
}
test("commit and inverse stay paired after restart without fabricating old grades", async () => {
  const { storage,store,id } = await setup();
  const before = store.getCard(id);
  await store.reviewCard(id,"good",200);
  const reopened = new RecallStore(storage);
  await reopened.load();
  const [event] = reopened.memory().events;
  expect(previewHistory(JSON.stringify({version:1,events:store.memory().events}),[event]).additions).toBe(0);
  expect(event.before).toEqual(before?.schedule);
  expect(remaining(reopened.memory(),200).fresh).toBe(9999);
  expect(remaining(reopened.memory(),86400000).fresh).toBe(10000);
  await reopened.undo(event.id,201);
  expect(reopened.getCard(id)).toEqual(before);
  await expect(reopened.undo(event.id,202)).rejects.toThrow();
  expect(completed(reopened.memory().events)).toEqual([]);
  const events = reopened.memory().events;
  expect(previewHistory(JSON.stringify({version:1,events}),events).additions).toBe(0);
  expect(() => previewHistory(JSON.stringify({version:1,events:[...events,event]}),[])).toThrow();
  const bad = JSON.parse(storage.bytes()!) as { memory: { events:{after:string}[] } };
  bad.memory.events[0].after = "corrupt";
  expect(decodeRecall(JSON.stringify(bad)).status).toBe("invalid");
});
test("policy, suspension and stale preview never rewrite due dates", async () => {
  const { store,id } = await setup();
  const s = store.getCard(id)!.schedule;
  const policy = { ...DEFAULT_STUDY, retention:0.95, secondMinutes:20 };
  const revision = store.getRevision();
  await store.configure(policy,[id],revision);
  await expect(store.configure(policy,[],revision)).rejects.toThrow();
  await expect(store.reviewCard(id,"again",200)).rejects.toThrow();
  await store.configure(policy,[],store.getRevision());
  expect(store.getCard(id)?.schedule).toEqual(s);
  expect((await store.reviewCard(id,"good",200)).intervalMs).toBe(1200000);
  expect(() => rateSchedule(s,"good",200,{...policy,retention:1})).toThrow();
});
