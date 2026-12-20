import { test,expect } from "vitest";
import { sourceLeads } from "../../recall/quality";
import { candidate, memoryStorage, request } from "../../recall/testSupport";
import { RecallStore } from "../../recall/store/recallStore";

test("document leads stay in the selected card set and make no duplicate decision",async()=>{
  const store=new RecallStore(memoryStorage());
  await store.load();
  await store.reconcile(request([candidate("A","A.md"),candidate("B","B.md")]));
  const cards=store.listCards();
  const results=sourceLeads(cards[0],cards,[{path:"unknown.md",score:1},{path:cards[0].path,score:1},{path:cards[1].path,score:0.87}]);
  expect(results).toEqual([{cards,kind:"similar",score:0.87}]);
});
