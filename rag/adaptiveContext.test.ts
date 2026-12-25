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
