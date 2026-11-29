import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { extract, limits, rank, scriptOf, stopwords } from "../health/portrait/extract";
import {
  confirmedText,
  occurrences,
  scanPortrait,
  type PortraitFile,
  type PortraitOptions,
  type PortraitSnapshot,
  type PortraitSource
} from "../health/portrait/portraitScan";

const defaults: PortraitOptions = { folder: "", tag: "", exclude: "Шаблоны", profile: "mixed", quotes: false, script: "all" };
const signal = () => new AbortController().signal;
function fixture(contents: Record<string, string>) {
  const files = new Map<string, PortraitFile>(),
    reads: string[] = [];
  for (const [path, text] of Object.entries(contents))
    files.set(path, { path, identity: {}, revision: "1", bytes: text.length, tags: [], vocabulary: false });
  const source: PortraitSource = {
    inventory: () => files.values(),
    current: (file) => files.get(file.path)?.revision === file.revision,
    read: async (file) => {
      reads.push(file.path);
      return contents[file.path];
    }
  };
  const run = (previous?: PortraitSnapshot, options = defaults) => scanPortrait(source, options, previous, signal(), () => {});
  return { files, source, reads, run };
}
it("counts the supplied independent Markdown corpus, paths and overlapping phrases exactly", async () => {
  const contents = Object.fromEntries(
    ["A.md", "B.md", "C.md", "Шаблоны/Template.md"].map((path) => [path, readFileSync("tests/fixtures/portrait/" + path, "utf8")])
  );
  const f = fixture(contents);
  f.files.get("Шаблоны/Template.md")!.issue = "excluded";
  f.files.get("A.md")!.tags = ["sql", "learning"];
  f.files.get("B.md")!.tags = ["sql"];
  const s = await f.run();
  expect([s.total, s.distinct, s.eligible, s.files.size, s.excluded, s.failed, s.unknown]).toEqual([18, 8, 3, 3, 1, 0, 0]);
  const expected: Record<string, [number, number]> = {
    индекс: [6, 2],
    sql: [3, 2],
    запрос: [2, 2],
    и: [2, 2],
    данные: [2, 1],
    связь: [1, 1],
    источник: [1, 1],
    итог: [1, 1],
    "sql запрос": [2, 2],
    "индекс индекс": [1, 1]
  };
  for (const [key, [count, docs]] of Object.entries(expected)) expect(s.ranks.get(key)).toEqual({ key, count, docs });
  expect(Array.from(s.files.values(), (e) => e.words)).toEqual([11, 4, 3]);
  expect(s.tags.get("sql")).toEqual(["A.md", "B.md"]);
  expect((await f.run(s, { ...defaults, quotes: true })).total).toBe(20);
  expect(occurrences(s, "индекс", 1, 4).map((h) => contents[h.entry.file.path].slice(h.start, h.end).toLowerCase())).toEqual(
    Array(4).fill("индекс")
  );
});
it("retains original UTF-16 offsets across BOM, line endings, astral characters and decomposed forms", async () => {
  const text = "\uFEFF# Words\r\n🙂 Ёлка ёлка Е\u0308лка елка\rnon-stop don't Рyс 123 é2";
  const e = await extract(text, defaults, false, signal());
  const positions = e.terms.get("ёлка")!;
  expect([0, 3, 6].map((i) => [text.slice(positions[i], positions[i + 1]), positions[i + 2]])).toEqual([
    ["Ёлка", 1],
    ["ёлка", 1],
    ["Е\u0308лка", 1]
  ]);
  for (const key of ["елка", "non-stop", "don't", "рyс", "é2"]) expect(e.terms.has(key)).toBe(true);
  expect(e.terms.has("123")).toBe(false);
  expect(scriptOf("Рyс")).toBe("mixed");
  expect(scriptOf("猫")).toBe("other");
  const mixed = await extract(text, { ...defaults, script: "mixed" }, false, signal());
  expect(mixed.words).toBe(1);
});
it("keeps Markdown, stopword, script, quote, numeric and punctuation boundaries", async () => {
  const text = [
    "---",
    "title: Hidden",
    "---",
    "one the two. three, four",
    "one 123 two",
    "one \x60hidden\x60 two",
    "[shown label](https://host/a(b)) ![hidden](x) [[dir/Page|Alias]] ![[hidden]] [[dir/Name]]",
    "left %%hidden",
    "still hidden%% right #hidden",
    "<!-- secret -->",
    "<script>",
    "let hidden",
    "</script>",
    "~~~sql",
    "fenced hidden",
    "~~~",
    "    indented hidden",
    "  - nested words",
    "> hidden quote",
    "# Flashcards",
    "hidden::hidden",
    "### Header",
    "hidden",
    "## Flashcards",
    "hidden",
    "New visible",
    "===",
    "## Vocabulary",
    "hidden::hidden",
    "# End",
    "a a a a",
    "one рус two",
    "one https://host/path two"
  ].join("\n");
  const e = await extract(text, { ...defaults, script: "latin" }, true, signal());
  for (const key of [
    "hidden",
    "secret",
    "https",
    "one two",
    "two three",
    "three four",
    "left right",
    "label alias",
    "alias name",
    "fenced",
    "header",
    "flashcards",
    "vocabulary"
  ])
    expect(e.terms.has(key), key).toBe(false);
  for (const key of ["shown label", "one the two", "new visible", "nested words", "alias", "name", "end"])
    expect(e.terms.has(key), key).toBe(true);
  expect(e.terms.get("a a")!.length / 3).toBe(3);
  expect(e.terms.get("a a a")!.length / 3).toBe(2);
  expect(stopwords.has("the")).toBe(true);
});
it("reuses unchanged files, revalidates context, intersects scope and distinguishes unavailable metadata", async () => {
  const data = { "x/A.md": "one two", "x/B.md": "two two", "xy/C.md": "three" };
  const f = fixture(data);
  const opts = { ...defaults, folder: "x", tag: "one" };
  f.files.get("x/A.md")!.tags = ["one"];
  f.files.get("x/B.md")!.issue = "metadata";
  const subset = await f.run(undefined, opts);
  expect([subset.files.size, subset.unknown]).toEqual([1, 1]);
  delete f.files.get("x/B.md")!.issue;
  const all = await f.run(subset);
  f.reads.length = 0;
  expect((await f.run(all)).total).toBe(5);
  expect(f.reads).toEqual([]);
  data["x/A.md"] = "replacement";
  expect(await confirmedText(f.source, all.files.get("x/A.md")!)).toBeUndefined();
  f.files.set("x/A.md", { ...f.files.get("x/A.md")!, revision: "2" });
  f.files.delete("xy/C.md");
  f.reads.length = 0;
  const next = await f.run(all);
  expect(f.reads).toEqual(["x/A.md"]);
  expect(next.ranks).toEqual((await f.run()).ranks);
  const old = f.files.get("x/B.md")!;
  f.files.delete(old.path);
  Object.assign(data, { "y/B.md": "two two" });
  f.files.set("y/B.md", { ...old, path: "y/B.md" });
  const renamed = await f.run(next);
  expect(renamed.ranks).toEqual((await f.run()).ranks);
  expect(renamed.folders.get("y")?.words).toBe(2);
});
it("bounds malformed input and cancels a pending generation without publishing it", async () => {
  for (const text of [
    "---\nprivate",
    "~~~\nprivate",
    "<!--private",
    "<script>private",
    "![a](incomplete",
    "a".repeat(limits.line + 1)
  ])
    await expect(extract(text, defaults, false, signal())).rejects.toThrow();
  const f = fixture({ "A.md": "x", "B.md": "x" }),
    c = new AbortController();
  const pending = scanPortrait(f.source, defaults, undefined, c.signal, () => c.abort());
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(f.reads).toEqual([]);
  expect((await f.run()).total).toBe(2);
  expect(
    rank(
      [
        { key: "z", count: 3, docs: 2 },
        { key: "a", count: 2, docs: 2 },
        { key: "b", count: 2, docs: 2 }
      ],
      "docs"
    ).map((r) => r.key)
  ).toEqual(["z", "a", "b"]);
});
it("keeps technical text inside comments, nested HTML, list-shaped code and quote continuations out of the portrait", async () => {
  const source = [
    "    - code inside indentation",
    "Visible",
    "> quote",
    "lazy continuation",
    "",
    "- parent",
    "  - nested child",
    "## Flashcards",
    "<!--",
    "## Hidden",
    "-->",
    "ignored::card",
    "## Public",
    "İ <span>hidden</span> after"
  ].join("\n");
  const result = await extract(source, defaults, false, signal());
  for (const key of ["code", "hidden", "card", "quote", "lazy"]) expect(result.terms.has(key)).toBe(false);
  for (const key of ["visible", "parent", "nested child", "after"]) expect(result.terms.has(key)).toBe(true);
  await expect(extract("<div><div>hidden</div>private</div>", defaults, false, signal())).rejects.toThrow("syntax");
});
it("incremental caps admit the same documents as cold aggregation and preserve previous ranks", async () => {
  const oldCap = limits.distinctTerms;
  try {
    limits.distinctTerms = 4;
    const data = { "A.md": "alpha", "B.md": "beta", "C.md": "gamma" };
    const f = fixture(data),
      first = await f.run();
    f.files.set("A.md", { ...f.files.get("A.md")!, revision: "2" });
    data["A.md"] = "new word";
    const warm = await f.run(first),
      cold = await f.run();
    expect(warm.ranks).toEqual(cold.ranks);
    expect(warm.issues).toEqual(cold.issues);
    expect(first.ranks.get("alpha")).toEqual({ key: "alpha", count: 1, docs: 1 });
    expect(warm.issues.get("C.md")).toBe("limit");
  } finally {
    limits.distinctTerms = oldCap;
  }
});
