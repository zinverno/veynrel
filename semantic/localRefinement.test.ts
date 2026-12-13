import { expect, it, vi } from "vitest";
import { localRefinement } from "./localRefinement";

const docs = ["First.md", "Second.md"].map((path, i) => ({ path, score: 0.6 - i / 10, matches: [] }));
function fixture() {
  let valid = true;
  const read = vi.fn(async (path: string) => ({ path, content: "---\nprivate: test\n---\n" + (path === "First.md" ? "Alpha" : "Beta"), isCurrent: () => valid }));
  const encode = vi.fn(async (texts: string[]) => texts.map(t => new Float32Array(t.includes("Alpha") ? [0, 1] : [1, 0])));
  const session = localRefinement({ model: "bge-m3", endpoint: "local", encode }, "topic", docs, read, () => true, new AbortController().signal);
  return { ...session, read, encode, invalidate: () => { valid = false; } };
}
it("sends only the previewed passages, keeps original evidence and never persists a second index", async () => {
  const x = fixture();
  await expect(x.refine()).rejects.toThrow();
  expect(x.read).not.toHaveBeenCalled();
  const input = ["topic", "Alpha", "Beta"];
  expect(await x.local.preview()).toBe(JSON.stringify({ model: "bge-m3", input }, null, 2));
  expect(x.encode).not.toHaveBeenCalled();
  const result = await x.refine();
  expect(x.encode.mock.calls[0][0]).toEqual(input);
  expect(result.results[0]).toMatchObject(docs[1]);
  await expect(x.refine()).rejects.toThrow();
  expect(x.encode).toHaveBeenCalledOnce();
});
it("expires stale sources before sending and rejects malformed vectors", async () => {
  const x = fixture();
  await x.local.preview();
  x.invalidate();
  await expect(x.refine()).rejects.toThrow();
  expect(x.encode).not.toHaveBeenCalled();
  const y = fixture();
  await y.local.preview();
  y.encode.mockResolvedValueOnce([new Float32Array(2), new Float32Array(2), new Float32Array(2)]);
  await expect(y.refine()).rejects.toThrow();
});
