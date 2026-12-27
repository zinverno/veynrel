import { describe, expect, it, vi } from "vitest";
import { MarkdownChunker } from "../chunking/markdownChunker";
import { AdaptiveContext, type AdaptiveDependencies } from "./adaptiveContext";
import { inspectEvidence } from "./evidence";
import { routeQuestion } from "./strategy";
import type { RagRetrieval } from "./types";

function fixture(extra: Record<string, string> = {}) {
  const texts: Record<string, string> = {
    "Старт.md": "Талон ЯНТАРЬ-91 передан в комитет.",
    "Шаг.md": "У комитета заказ ЗВЕЗДА-708.",
    "Финиш.md": "ЗВЕЗДА-708 отправлена 2025-11-08 в «Западный порт».",
    "Инструкция.md": "PRIVATE-117",
    ".vault/Секрет.md": "PRIVATE-118",
    ...extra,
  };
  const chunker = new MarkdownChunker();
  const files = Object.entries(texts).map(([path, content]) => ({
    path,
    content,
    isCurrent: () => !invalid.has(path),
  }));
  // Match IndexingService.previewFromText, including its 240-code-point cap.
  const metadata = files.flatMap((doc) => chunker.chunk(doc).map(({ text, ...chunk }) => ({
    ...chunk,
    preview: Array.from(text.replace(/\s+/gu, " ").trim()).slice(0, 240).join(""),
  })));
  const invalid = new Set<string>();
  const stats = {
    generation: 5,
    initialized: true,
    count: metadata.length,
    dimensions: 3,
    embeddingSpaceId: "control",
    binaryBytes: 0,
  };
  const readPaths = vi.fn(async (paths: readonly string[]) => ({
    documents: files.filter((f) => paths.includes(f.path)),
    missingPaths: [] as string[],
  }));
  const search = vi.fn(async () => [
    { path: "Старт.md", score: 0.87, matches: [] },
  ]);
  const d: AdaptiveDependencies = {
    source: { readAll: vi.fn(async () => files), readPaths },
    chunker,
    vectorStore: { getStats: () => stats, listMetadata: () => metadata },
    searchService: { search },
  };
  const options: RagRetrieval = {
    mode: "smart",
    current: () => true,
    allowed: (p) => p !== "Инструкция.md",
    links: () => ({
      "Шаг.md": { "Старт.md": 1 },
      "Инструкция.md": { "Шаг.md": 1 },
    }),
  };
  const adaptive = new AdaptiveContext();
  const run = (q = "Как связан ЯНТАРЬ-91 с отправкой?") =>
    adaptive.build(q, options, d);
  return { files, invalid, stats, options, adaptive, run, readPaths, search };
}

describe("Adaptive Ask Vault", () => {
  it("REVOKE · drops the snapshot as soon as the old context detects denied access", async () => {
    const h = fixture();
    try {
      const answer = await h.run();
      const permit = h.options.allowed;
      const reads = h.readPaths.mock.calls.length;
      h.options.allowed = p => permit(p) && p !== "Финиш.md";
      expect(() => answer.assertCurrent?.()).toThrow("changed");
      h.options.allowed = permit;
      await h.run();
      expect(h.readPaths.mock.calls.length).toBeGreaterThan(reads);
    } finally { h.adaptive.clear(); }
  });

  it("REVOKE · a clear while reading cannot repopulate the graph or publish a stale context", async () => {
    const h = fixture();
    try {
      h.readPaths.mockImplementationOnce(async paths => {
        h.adaptive.clear();
        return { documents: h.files.filter(f => paths.includes(f.path)), missingPaths: [] };
      });
      await expect(h.run()).rejects.toThrow("changed");
      const current = await h.run();
      expect(h.readPaths).toHaveBeenCalledTimes(2);
      h.adaptive.clear();
      expect(() => current.assertCurrent?.()).toThrow("changed");
    } finally { h.adaptive.clear(); }
  });

  it("REVOKE · a stale validator cannot evict the replacement snapshot", async () => {
    const h = fixture();
    try {
      const old = await h.run();
      h.adaptive.clear();
      const fresh = await h.run();
      const reads = h.readPaths.mock.calls.length;
      await expect(old.revalidate?.()).rejects.toThrow("changed");
      await h.run();
      expect(h.readPaths).toHaveBeenCalledTimes(reads);
      fresh.assertCurrent?.();
    } finally { h.adaptive.clear(); }
  });

  it("REVOKE · restoring permission never revives answers tied to the rejected snapshot", async () => {
    const h = fixture();
    try {
      const old = await h.run();
      const other = await h.run();
      const permit = h.options.allowed;
      h.options.allowed = p => permit(p) && p !== "Финиш.md";
      expect(() => old.assertCurrent?.()).toThrow("changed");
      h.options.allowed = permit;
      const fresh = await h.run();
      await expect(old.revalidate?.()).rejects.toThrow("changed");
      expect(() => other.assertCurrent?.()).toThrow("changed");
      fresh.assertCurrent?.();
    } finally { h.adaptive.clear(); }
  });

  it("BRIDGE · an exact two-step handoff outranks a matching page header and nearby codes", async () => {
    const h = fixture({
      "A.md": "# Project IX-204\n\nProject IX-204 dispatch records and revision notes.\n\n## Handoff\n\nIX-204 uses KA-605.\n\n[[B]]",
      "B.md": "KA-605 was sent to UN-891.",
      "C.md": "UN-891 is handled by Willow.",
      "D.md": "IX-204 uses KA-6050.",
      "E.md": "IX-204 determines the revision of the dispatch records.",
      "F.md": "Revised dispatch records for IX-204.",
      "G.md": "IX-204 dispatch records and version labels.",
    });
    h.options.links = () => ({ "A.md": { "B.md": 1 } });
    try {
      const c = await h.run("Trace the project IX-204 dispatch records and revision notes.");
      const first = c.sources.slice(0, 3);
      expect(first.map(s => s.path)).toEqual(["A.md", "B.md", "C.md"]);
      expect(first[0].text).toContain("KA-605.");
      expect(first.map(s => s.id)).toEqual(["S1", "S2", "S3"]);
      expect(h.search).toHaveBeenCalledOnce();
    } finally { h.adaptive.clear(); }
  });

  it.each([
    ["Где талон ЯНТАРЬ-91?", "lookup"],
    ["Сопоставь итоговые данные по всем группам", "overview"],
    ["How are the tasks connected?", "links"],
    ["Why did this change?", "compare"],
    ["Сравни редакции документа", "compare"],
  ])("routes question text %s", (q, route) =>
    expect(routeQuestion(q)).toBe(route),
  );

  it("uses a reverse link then an identifier with no extra semantic search", async () => {
    const decoys = Object.fromEntries(
      Array.from({ length: 48 }, (_, i) => [
        "Восток" + i + ".md",
        "Комитет отправки ЯНТАРЬ " + i,
      ]),
    );
    const h = fixture(decoys);
    try {
      const c = await h.run();
      expect(c.sources.map((s) => s.path)).toEqual(
        expect.arrayContaining(["Старт.md", "Шаг.md", "Финиш.md"]),
      );
      expect(c.trace?.graphHops).toBeGreaterThan(0);
      expect(c.trace?.entityHops).toBeGreaterThan(0);
      expect(h.search).toHaveBeenCalledOnce();
      expect(c.sources.length).toBeLessThanOrEqual(32);
      expect(JSON.stringify(c.sources)).not.toContain("PRIVATE");
      expect(h.readPaths.mock.calls.flat(2)).not.toContain("Инструкция.md");
      const count = h.readPaths.mock.calls.length;
      await h.run();
      expect(h.readPaths.mock.calls).toHaveLength(count);
      h.invalid.add("Шаг.md");
      expect(() => c.assertCurrent?.()).toThrow("changed");
      expect((await h.run()).sources.some((s) => s.path === "Шаг.md")).toBe(
        false,
      );
    } finally {
      h.adaptive.clear();
    }
  });
  it("includes 30 different contributors in one summary", async () => {
    const h = fixture(
      Object.fromEntries(
        Array.from({ length: 30 }, (_, i) => [
          "Лист" + i + ".md",
          "Протокол фазы проекта НОЯБРЬ-53. Выполнено " + i + " работ.",
        ]),
      ),
    );
    try {
      const c = await h.run("Собери сводку по проекту НОЯБРЬ-53");
      expect(
        c.sources.filter((s) => s.text.includes("НОЯБРЬ-53")),
      ).toHaveLength(30);
      expect(c.usedCodePoints).toBeLessThanOrEqual(48000);
    } finally {
      h.adaptive.clear();
    }
  });
  it("rebuilds approved passages and avoids embedding the research question", async () => {
    const h = fixture({
      "Анкета.md": "---\ninternal: SECRET-42\n---\nОбщедоступная строка.",
    });
    h.options.mode = "research";
    const c = await h.run();
    expect(h.search).not.toHaveBeenCalled();
    expect(c.sources).toHaveLength(4);
    expect(JSON.stringify(c.sources)).not.toMatch(/SECRET|PRIVATE/u);
    h.stats.generation++;
    expect(() => c.assertCurrent?.()).toThrow("changed");
    h.files[0].content = "Несогласованное изменение.";
    await expect(h.run()).rejects.toThrow("changed");
  });
  it("drops revoked and stale pages, aborts on cancellation", async () => {
    const h = fixture();
    h.options.mode = "research";
    const c = await h.run();
    h.options.allowed = () => false;
    expect(() => c.assertCurrent?.()).toThrow("changed");
    const stop = new AbortController();
    h.options.signal = stop.signal;
    stop.abort();
    await expect(h.run()).rejects.toMatchObject({ name: "AbortError" });
  });
  it("flags unsupported literals, uncited statements and non-existent references separately", async () => {
    const h = fixture();
    h.options.mode = "research";
    const c = await h.run();
    const id = c.sources.find((s) => s.path === "Финиш.md")!.id;
    const checks = inspectEvidence(
      "ЗВЕЗДА-708, 2025-11-08 [" +
        id +
        "].\nВ «Горном порту» [" +
        id +
        "].\nДата 2025-11-09 [" +
        id +
        "].\nДругая запись 43 [S99].\nОтправка 12.",
      c,
    );
    expect(checks.known).toEqual([id]);
    expect(checks.unknown).toEqual(["S99"]);
    expect(checks.unsupported).toHaveLength(2);
    expect(checks.missing).toHaveLength(2);
  });
});

describe("Adaptive boundaries", () => {
  it.each([
    ["---  ", "---"],
    ["---", "---  "],
    ["---", "..."],
  ])("keeps YAML %s … %s private", async (start, end) => {
    const h = fixture({
      "Форма.md": [start, "phone: PRIVATE-900", end, "Текст формы."].join("\n"),
    });
    h.options.mode = "research";
    const c = await h.run();
    expect(c.sources.find((s) => s.path === "Форма.md")?.text).toBe(
      "Текст формы.",
    );
    expect(JSON.stringify(c.sources)).not.toContain("PRIVATE-900");
  });

  it("expires the working set on vault events even with unchanged metadata", async () => {
    const h = fixture();
    try {
      h.options.sourceRevision = 1;
      await h.run();
      h.files[0].content = h.files[0].content.replace("ЯНТАРЬ-91", "ЯНТАРЬ-41");
      h.options.sourceRevision = 2;
      const c = await h.run("Собери сводку по заказу ЗВЕЗДА-708");
      expect(h.readPaths).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(c.sources)).not.toContain("ЯНТАРЬ-91");
    } finally {
      h.adaptive.clear();
    }
  });
});

describe("Diverse evidence", () => {
  it("reserves a place for a different version among near-duplicate excerpts", async () => {
    const copies = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [
        "А-" + i + ".md",
        "Код МУЗЕЙ-7 отменён с 12 июня.\n\nСлужебное примечание " + i,
      ]),
    );
    const h = fixture({
      ...copies,
      "Я.md": "Код МУЗЕЙ-7 восстановлен с 14 июня.",
    });
    const c = await h.run("Код МУЗЕЙ-7 отменён с 12 июня?");
    const all = c.sources.map((s) => s.text).join(" ");
    expect(all).toContain("отменён");
    expect(all).toContain("восстановлен");
    expect(c.trace?.documents).toBeLessThanOrEqual(8);
  });
});

describe("Multi-document intent", () => {
  it.each([
    ["Покажи обе редакции записи об оплате", "compare"],
    ["Сколько стоил договор по двум подписанным актам?", "compare"],
    ["Цифры за две недели по журналу выезда", "lookup"],
    ["Do both published sources support the date?", "compare"],
    ["Do I have two days left?", "lookup"],
  ])("interprets %s", (text, expected) => {
    expect(routeQuestion(text)).toBe(expected);
  });
});

describe("Ask Vault adversarial controls", () => {
  it("AV03 · prefix matches cannot evict an exact code from the read budget", async () => {
    const h = fixture({
      ...Object.fromEntries(Array.from({ length: 42 }, (_, i) => [i + ".md", "Item DE-7" + i])),
      "Z.md": "Item DE-7",
    });
    const c = await h.run("DE-7?");
    expect(c.sources[0].path).toBe("Z.md");
  });
  it("AV06 · distinguishes signed amounts, codes, short quotes and uncited claims", async () => {
    const c = await fixture({ "Z.md": "Code B2-300, balance -12, «да»." }).run("B2-300?");
    const id = c.sources.find(s => s.path === "Z.md")!.id;
    const result = inspectEvidence(`B2-300 -12 «да» [${id}].\nB3-300 [${id}].\n12 [${id}].\n«нет» [${id}].\nЗапуск отменён.`, c);
    expect(result.unsupported).toEqual(["B3-300 .", "12 .", "«нет» ."]);
    expect(result.missing).toEqual(["Запуск отменён."]);
  });
  it("AV08 · invalidates a partial research corpus when more files become eligible", async () => {
    const h = fixture();
    h.options.mode = "research";
    const c = await h.run();
    h.options.allowed = () => true;
    expect(() => c.assertCurrent?.()).toThrow("changed");
  });
});

describe("Independent review controls", () => {
  it("AV06 · a source after punctuation belongs to just one sentence", async () => {
    const [source] = (await fixture().run("ЯНТАРЬ-91?")).sources;
    const c = { usedCodePoints: 0, sources: [
      { ...source, id: "S1", text: "Срок 112 дней." },
      { ...source, id: "S2", text: "Возврат 990 рублей." },
    ] };
    const evidence = inspectEvidence("Срок 990 дней. [S1] Возврат 112 рублей. [S2] Протокол принят.", c);
    expect(evidence.unsupported).toHaveLength(2);
    expect(evidence.missing).toEqual(["Протокол принят."]);
  });
  it("AV04 · two parallel neighbors do not establish a second hop", async () => {
    const h = fixture({ "Б.md": "Первый сосед", "В.md": "Второй сосед" });
    h.options.links = () => ({ "Б.md": { "Старт.md": 1 }, "В.md": { "Старт.md": 1 } });
    try {
      const c = await h.run("Куда ведёт цепочка ЯНТАРЬ-91?");
      expect(c.trace?.graphHops).toBe(2);
      expect(c.trace?.weak).toBe(true);
    } finally { h.adaptive.clear(); }
  });
});

describe("R26 Final · evidence and scope", () => {
  it.each([
    ["When did the PV-24 office open?", "PV-24 closed on 4 May 2032.", "PV-42 opened on 2 May 2032.", "PV-24 opened on 7 May 2032."],
    ["Во сколько начался осмотр на причале Ивовый в мае 2034 года?", "На причале Ивовый в мае 2034 года осмотр закончился в 08:15.", "На причале Ивовый в июле 2034 года осмотр начался в 06:00.", "На причале Ивовый в мае 2034 года осмотр начался в 07:25."],
    ["Who designed the Amber Gate trolley?", "The Amber Gate trolley was delivered by Sara.", "Ana designed the River Gate trolley.", "John Marsh designed the Amber Gate trolley."],
    ["What is the outer diameter of the KS-89 ring?", "The inner diameter of KS-89 is 8 cm.", "The outer diameter of KS-98 is 9 cm.", "KS-89 outer diameter is 10 cm."],
    ["Когда подписали акт «Пион»?", "Акт «Пион» не подписали 4 мая 2034 года.", "Акт «Лён» подписали 8 мая 2034 года.", "Акт «Пион» подписали 11 мая 2034 года."],
  ])("F1 · binds the claim to its subject and relation · %s", async (q, wrong, other, correct) => {
    for (const positive of [false, true]) {
      const h = fixture({ "Main.md": wrong, "Side.md": other, ...(positive ? { "Result.md": correct } : {}) });
      h.search.mockImplementation(async () => h.files.map(f => ({ path: f.path, score: 0.6, matches: [] })));
      try {
        const c = await h.run(q);
        expect(Boolean(c.trace?.supportGap)).toBe(!positive);
        expect(h.search).toHaveBeenCalledOnce();
      } finally { h.adaptive.clear(); }
    }
  });

  it("F1 · keeps two conflicting opening dates with their own source IDs", async () => {
    const h = fixture({ "North.md": "KV-71 opened on 3 March 2032.", "South.md": "KV-71 opened on 4 March 2032." });
    try {
      const c = await h.run("When did KV-71 open?");
      const pairs = c.trace?.conflict ?? [];
      expect(pairs).toHaveLength(2);
      expect(new Set(pairs.map(x => x.id)).size).toBe(2);
      for (const { id, value } of pairs)
        expect(c.sources.find(s => s.id === id)?.text).toContain(value);
      expect(c.trace?.supportGap).toBeFalsy();
    } finally { h.adaptive.clear(); }
  });

  it("F4 · counts records, not copies or paths", async () => {
    const one = "Transfer HD-30 on 2034-01-01: 5 kg.";
    const two = "Transfer HD-30 on 2034-02-02: 8 kg.";
    const three = "Transfer HD-30 on 2034-03-03: 7 kg.";
    for (const full of [false, true]) {
      const h = fixture({ "First.md": full ? one + "\n" + two : one, "Second.md": full ? three : one + "\nCopy." });
      try {
        const c = await h.run("List all 3 transfers for HD-30.");
        expect(Boolean(c.trace?.supportGap)).toBe(!full);
      } finally { h.adaptive.clear(); }
    }
  });

  const comparisons: [string, string[], boolean][] = [
    ["List all 2 transfers for CT-78.", ["Transfer CT-78 on 2033-02-01: 7 kg.", "Transfer CT-78 on 2033-02-01: 7 kg.\n\nSee registry."], true],
    ["List all 3 workshops at show RD-48.", ["Morning workshops at RD-48: Tin Bell and Copper Pot.", "Afternoon workshop at RD-48: Old Mill."], false],
    ["List all 3 workshops at show RN-12.", ["RN-12 workshops: Moss Garden, River Tide and Silver Ring."], false],
    ["Compare the number of cases in QA-70 and AX-13.", ["QA-70 has 8 cases.", "AX-13 has 7 cases."], false],
    ["Compare the number of cases in QA-70 and AX-13.", ["QA-70 has 8 cases.", "AX-31 has 7 cases."], true],
  ];
  it.each(comparisons)("F4 · distinct rows and comparison subjects · %s", async (q, records, missing) => {
    const notes: Record<string, string> = {};
    for (const [i, text] of records.entries()) notes["Sheet" + i + ".md"] = text;
    const h = fixture(notes);
    h.search.mockImplementation(async () => h.files.map(f => ({ path: f.path, score: 0.6, matches: [] })));
    try {
      const c = await h.run(q);
      expect(Boolean(c.trace?.supportGap)).toBe(missing);
      expect(c.trace?.weak).toBe(missing);
      expect(c.trace?.conflict).toBeUndefined();
    } finally { h.adaptive.clear(); }
  });

  it("F5 · a revoked path cannot survive a warm graph or an old result", async () => {
    const h = fixture();
    try {
      const c = await h.run();
      const revoked = "Финиш.md";
      expect(c.sources.map(s => s.path)).toContain(revoked);
      const permit = h.options.allowed;
      h.options.allowed = p => permit(p) && p !== revoked;
      expect(() => c.assertCurrent?.()).toThrow("changed");
      const next = await h.run();
      expect(next.sources.map(s => s.path)).not.toContain(revoked);
    } finally { h.adaptive.clear(); }
  });
});
