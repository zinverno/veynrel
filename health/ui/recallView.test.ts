import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => {
  class Element {
    open = false; style: Record<string, string> = {};
    children: Element[] = []; text = ""; cls = ""; tag = "div"; disabled = false; parent?: Element;
    attrs: Record<string, string> = {}; listeners = new Map<string, Set<(event: unknown) => void>>();
    ownerDocument: { activeElement: Element | null; onFocus?: (target: Element) => void } = { activeElement: null };
    private append(tag: string, opts: { text?: string; cls?: string; attr?: Record<string, string> } = {}): Element {
      const child = new Element(); Object.assign(child, { tag, text: opts.text ?? "", cls: opts.cls ?? "", attrs: opts.attr ?? {}, parent: this, ownerDocument: this.ownerDocument });
      this.children.push(child); return child;
    }
    createSvg(tag: string, opts: { cls?: string; attr?: Record<string, string> } = {}): Element { return this.append(tag, opts); }
    createEl(tag: string, opts: { text?: string; cls?: string; attr?: Record<string, string> } = {}): Element { return this.append(tag, opts); }
    createDiv(opts: { cls?: string; attr?: Record<string, string> } = {}): Element { return this.append("div", opts); }
    createSpan(opts: { text?: string; cls?: string; attr?: Record<string, string> } = {}): Element { return this.append("span", opts); }
    set textContent(text: string) { this.text = text; }
    addClass(...classes: string[]): void { this.cls += ` ${classes.join(" ")}`; }
    toggleClass(cls: string, on: boolean): void { if (on) this.addClass(cls); }
    empty(): void { this.children = []; this.text = ""; }
    setText(text: string): void { this.text = text; }
    setAttribute(key: string, value: string): void { this.attrs[key] = value; }
    getAttribute(key: string): string | null { return this.attrs[key] ?? null; }
    all(): Element[] { return [this, ...this.children.flatMap((child) => child.all())]; }
    contains(child: Element | null): boolean { return child !== null && this.all().includes(child); }
    querySelectorAll(selector: string): Element[] {
      if (selector === "details[data-health-disclosure]") return this.all().filter(e => e.tag === "details" && e.attrs["data-health-disclosure"] !== undefined);
      throw new Error(`Unsupported test selector: ${selector}`);
    }
    querySelector(selector: string): Element | undefined {
      if (selector === "summary") return this.all().find(e => e.tag === "summary");
      const match = selector.match(/^\[([\w-]+)(?:="([^"]+)")?\]$/u);
      return match ? this.all().find((element) => match[2] ? element.attrs[match[1]] === match[2] : element.attrs[match[1]] !== undefined) : undefined;
    }
    closest(_selector: string): Element | undefined {
      return ["input", "textarea", "select"].includes(this.tag) || (this.attrs.contenteditable !== undefined && this.attrs.contenteditable !== "false") || this.attrs.role === "textbox"
        ? this : this.parent?.closest(_selector);
    }
    focus(): void {
      this.ownerDocument.onFocus?.(this);
      if (!this.disabled) this.ownerDocument.activeElement = this;
    }
    addEventListener(type: string, listener: (event: unknown) => void): void {
      const listeners = this.listeners.get(type) ?? new Set(); listeners.add(listener); this.listeners.set(type, listeners);
    }
    removeEventListener(type: string, listener: (event: unknown) => void): void { this.listeners.get(type)?.delete(listener); }
    click(): void { if (!this.disabled) for (const listener of [...this.listeners.get("click") ?? []]) listener({ target: this, preventDefault() {} }); }
    key(key: string, extra: Record<string, unknown> = {}): void {
      const event = { key, target: this, preventDefault: vi.fn(), ...extra };
      this.dispatchKey(event);
    }
    private dispatchKey(event: unknown): void {
      for (const listener of [...this.listeners.get("keydown") ?? []]) listener(event);
      this.parent?.dispatchKey(event);
    }
    action(key: string): Element | undefined { return this.querySelector(`[data-health-action="${key}"]`); }
    texts(): string { return this.all().map((element) => element.text).join("\n"); }
  }
  class ItemView { contentEl = new Element(); app: unknown; constructor(leaf: { app: unknown }) { this.app = leaf.app; } }
  class Modal { contentEl = new Element(); titleEl = new Element(); open(): void {} close(): void {} }
  class TFile { path = "A.md"; basename = "A"; extension = "md"; stat = { mtime: 1, size: 100 }; }
  class MarkdownView { file: unknown; }
  return { Element, ItemView, Modal, TFile, MarkdownView, requestUrl: vi.fn(), setIcon: vi.fn(), Notice: vi.fn(),
    setTimeout: vi.fn<(callback: () => void, delay: number) => number>(() => 1), clearTimeout: vi.fn() };
});
vi.mock("obsidian", () => ({ ...mocks, getLanguage: () => "en", normalizePath: (path: string) => path, parseYaml: () => ({}), parseLinktext: (path: string) => ({ path, subpath: "" }) }));
import { toolsFixture } from "./testSupport";
import { setLanguage } from "../../i18n";
import { productFixture, cardsPath, recallRoot } from "../../recall/product/testSupport";
import { legacyCandidate, gate } from "../../recall/testSupport";
import { HealthPluginController } from "../obsidian/healthPluginController";
import { preferencesFixture, flush, root } from "../obsidian/testSupport";
import { VeynrelHealthView } from "./VeynrelHealthView";
import { registerHealth } from "../obsidian/registerHealth";
import { openHealthNote } from "../obsidian/openHealthNote";
import { formatRecallInterval, recallViewModel } from "./recallViewModel";
import type { RecallRating } from "../../recall/scheduler/types";
import { RecallHealthAdapter } from "../../recall/product/recallHealthAdapter";
import { RecallAuthoringAdapter } from "../../recallAuthoring";

function currentPage(content: InstanceType<typeof mocks.Element>): string | undefined {
  const page = content.all().find(e => e.attrs["data-page"])?.attrs["data-page"];
  return ["discover", "semantic-map", "semantic-neighborhood", "connection-opportunities", "topology"].includes(page ?? "") ? "semantic" : page === "process" ? "tools" : page;
}
function go(content: InstanceType<typeof mocks.Element>, page: string, optional = false): void {
  if (["settings", "history"].includes(page)) { content.action(`nav-${page}`)!.click(); return; }
  content.action("nav-home")?.click();
  if (page === "home") return;
  const card = content.action(`overview-${page === "health" ? "check" : page}`);
  if (optional && !card) return;
  if (!card) throw new Error(`Missing Overview route: ${page}`);
  card.click();
}
beforeEach(() => {
  setLanguage("en"); mocks.requestUrl.mockClear();
  mocks.setTimeout.mockClear(); mocks.clearTimeout.mockClear();
  vi.stubGlobal("window", { setTimeout: mocks.setTimeout, clearTimeout: mocks.clearTimeout });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function fixture(raw?: string, onboarded = true, withAuthoring = false) {
  const f = productFixture(raw), p = preferencesFixture({ profileChosen: onboarded, onboardingCompleted: onboarded });
  const health = new HealthPluginController(f.app, "ai-knowledge-hub", p.preferences, undefined, new RecallHealthAdapter(f.product));
  const settings = { provider: "ollama" as const, model: "synthetic", apiKey: "", baseUrl: "http://localhost:11434/v1", temperature: 0.5, topK: 5 };
  const build = vi.fn(async (content: string) => ({ newContent: `${content}\n\n## Flashcards\n#flashcards\nGenerated::PRIVATE ANSWER`, cardCount: 1 }));
  const processNote = vi.fn(async (_file: unknown, transform: (content: string) => string) => {
    const next = transform(await f.vault.read()); f.vault.read.mockResolvedValue(next); return next;
  });
  const workspaceOn=vi.fn<(key:string,listener:()=>void)=>void>();
  if (withAuthoring) {
    Object.setPrototypeOf(f.note, mocks.TFile.prototype);
    Object.assign(f.workspace, { getActiveFile: () => f.note, getLeavesOfType: () => [{ view: Object.assign(new mocks.MarkdownView(), { file: f.note }) }], on: workspaceOn, offref: vi.fn() });
    Object.assign(f.vault, { process: processNote });
  }
  const authoring = withAuthoring ? new RecallAuthoringAdapter(f.app, { get: () => settings, update: vi.fn(), subscribe: () => vi.fn() }, f.product, build, undefined, async () => true) : undefined;
  const view = new VeynrelHealthView({ app: f.app } as never, health, toolsFixture(), undefined, f.product, undefined, authoring);
  const content = view.contentEl as unknown as InstanceType<typeof mocks.Element>;
  return { ...f, view, content, health, authoring, build, settings, processNote, workspaceOn, action: (key: string) => content.action(key)! };
}
async function reviewFixture() {
  const f = fixture(); await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
  f.action("recall-refresh").click(); await vi.waitFor(() => expect(f.content.action("recall-start")).toBeDefined());
  f.action("recall-start").click(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false)); f.time(200); return f;
}

const recallCard = (f: ReturnType<typeof fixture>) => f.content.querySelector('[data-dimension="recall"]')!;
it("shows authoring inline and groups due/active/new with the next action, without automatic inventory", async () => {
  const f = fixture(undefined, true, true); await f.view.onOpen(); go(f.content, "recall"); await flush();
  expect(f.content.action("recall-authoring-about")).toBeUndefined();
  expect(f.content.texts()).toContain("Turn a note into review cards");
  expect(f.vault.read).not.toHaveBeenCalled();
  f.action("recall-refresh").click(); await vi.waitFor(() => expect(f.content.action("recall-start")).toBeDefined());
  const overview = f.content.all().find(e => e.cls === "veynrel-recall-overview")!;
  expect(overview.all().filter(e => e.tag === "dt")).toHaveLength(3);
  expect(overview.action("recall-start")).toBeDefined(); expect(overview.action("recall-refresh")).toBeDefined();
  expect(f.build).not.toHaveBeenCalled(); await f.view.onClose();
});
const healthBytes = (f: ReturnType<typeof fixture>) => [...f.files].filter(([path]) => path.startsWith(`${root}/`));

describe("Recall authoring presentation", () => {
  it.each(["cancel", "navigate", "close"])("keeps overview and confirmation passive, including %s", async (action) => {
    const f = fixture(undefined, true, true); await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    f.action("recall-authoring-create").click();
    expect(f.content.ownerDocument.activeElement?.attrs["data-recall-authoring-confirmation"]).toBe("true");
    expect(f.content.texts()).toContain("A.md"); expect(f.content.texts()).toContain("32000");
    expect(f.content.texts()).toContain("configured Ollama endpoint"); expect(f.content.texts()).toContain("review the generated cards");
    expect(f.content.texts()).not.toContain("PRIVATE ANSWER");
    if (action === "cancel") f.action("recall-authoring-cancel").click();
    if (action === "navigate") go(f.content, "health");
    if (action === "close") await f.view.onClose();
    await f.authoring!.generate();
    expect(f.vault.read).not.toHaveBeenCalled(); expect(f.build).not.toHaveBeenCalled(); expect(f.processNote).not.toHaveBeenCalled();
    expect(f.adapter.write).not.toHaveBeenCalled(); expect(f.authoring!.getSnapshot().state).toBe("idle");
  });

  it.each(["en", "ru"] as const)("renders localized authoring progress, first-run truth and immediate review in %s", async (language) => {
    setLanguage(language); const f = fixture(undefined, true, true); await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    f.action("recall-authoring-create").click(); f.action("recall-authoring-generate").click();
    expect(f.content.all().find((element) => element.cls.includes("veynrel-recall-authoring"))?.attrs["aria-busy"]).toBe("true");
    await vi.waitFor(() => expect(f.authoring!.getSnapshot().state).toBe("success"));
    expect(f.content.texts()).not.toMatch(/@recall\.|PRIVATE ANSWER/u);
    expect(f.content.texts()).toContain(language === "en" ? "Created 1 flashcard." : "Создана 1 карточка.");
    expect(f.content.texts()).toContain(language === "en" ? "full flashcard inventory is not yet established" : "Полный поиск карточек ещё не подтверждён");
    expect(f.action("recall-start").cls).toContain("mod-cta"); expect(f.action("recall-authoring-create").cls).not.toContain("mod-cta");
    f.action("recall-start").click(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false)); expect(f.content.action("recall-authoring-create")).toBeUndefined();
    f.action("recall-back").click(); expect(f.content.action("recall-authoring-create")).toBeDefined();
    go(f.content, "health"); expect(recallCard(f).texts()).toContain(language === "en" ? "Review recommended" : "Пора повторить");
    expect(healthBytes(f)).toEqual([]);
  });

  it("directs unconfigured setup to Deep without note IO and keeps blocked Recall authoring available", async () => {
    const f = fixture("{broken", true, true); f.settings.model = "";
    await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    expect(f.content.texts()).toContain("Configure Deep Intelligence to generate flashcards");
    expect(f.content.action("recall-authoring-create")).toBeUndefined();
    f.settings.model = "synthetic"; go(f.content, "health"); go(f.content, "recall");
    f.action("recall-authoring-create").click(); f.action("recall-authoring-generate").click();
    await vi.waitFor(() => expect(f.content.texts()).toContain("Cards were added to the note. Recover Recall"));
    expect(f.files.get(cardsPath)).toBe("{broken"); expect(f.adapter.write).not.toHaveBeenCalled();
  });
});

function expectRecallCounts(content: InstanceType<typeof mocks.Element>, due: number, active: number): void {
  const panel = content.all().find((e) => e.attrs["data-insight"] === "recall")!;
  const metrics = panel.all().filter((e) => e.cls === "veynrel-dashboard-metric").map((e) => e.children.map((c) => c.text));
  expect(metrics.slice(0, 2)).toEqual([[String(due), "Due"], [String(active), "Active"]]);
  const card = content.all().find((e) => e.attrs["data-dimension"] === "recall")!;
  expect(card.all().find((e) => e.cls === "veynrel-dashboard-number")?.text).toBe(String(due));
}

describe("Recall Health integration", () => {
  it("keeps construction/onboarding dormant, then makes first-run Recall actionable without IO beyond metadata", async () => {
    const f = fixture(undefined, false);
    expect(f.adapter.exists).not.toHaveBeenCalled(); expect(f.factory).not.toHaveBeenCalled();
    await f.view.onOpen(); go(f.content, "health", true); f.health.initializeRecall(); expect(f.factory).not.toHaveBeenCalled();
    await f.health.updatePreferences({onboardingCompleted:true}); await flush(); go(f.content, "health");
    expect(recallCard(f).texts()).toContain("Not enabled"); expect(f.factory).toHaveBeenCalledTimes(1);
    const reads = f.adapter.read.mock.calls.length, exists = f.adapter.exists.mock.calls.length;
    expect(f.action("dimension-recall").tag).toBe("button"); f.action("dimension-recall").click(); await flush();
    expect(currentPage(f.content)).toBe("recall"); expect(f.content.texts()).toContain("Find flashcards");
    go(f.content, "health"); go(f.content, "health"); go(f.content, "semantic"); go(f.content, "health");
    expect(f.adapter.read).toHaveBeenCalledTimes(reads); expect(f.adapter.exists).toHaveBeenCalledTimes(exists);
    expect(f.vault.getMarkdownFiles).toHaveBeenCalledTimes(1); expect(f.vault.read).not.toHaveBeenCalled();
    expect(f.adapter.write).not.toHaveBeenCalled(); expect(mocks.requestUrl).not.toHaveBeenCalled();
  });

  it.each(["good", "easy", "hard", "again"] as const)("explicit inventory and %s update Health live without Findings or a Health scan", async (rating) => {
    const f = fixture(); await f.view.onOpen(); go(f.content, "health", true); await flush();
    const before = f.health.getState().snapshot!, bytes = healthBytes(f);
    expect(recallCard(f).texts()).toContain("Not enabled");
    await f.product.refreshCards(); expect(recallCard(f).texts()).toContain("Review recommended");
    expectRecallCounts(f.content, 1, 1);
    await f.product.startSession(); f.time(200); f.product.revealAnswer();
    const entered = gate(), hold = gate(), write = f.adapter.write;
    f.adapter.write = vi.fn(async (path, raw) => { entered.release(); await hold.promise; await write(path, raw); });
    const review = f.product.rate(rating); await entered.promise;
    expect(recallCard(f).texts()).toContain("Review recommended"); // No optimistic success before persistence.
    hold.release(); await review;
    expect(recallCard(f).texts()).toContain("Good"); expectRecallCounts(f.content, 0, 1);
    const after = f.health.getState().snapshot!;
    expect(after.openFindings).toBe(before.openFindings); expect(after.newFindings).toBe(before.newFindings);
    expect(after.recommendation).toEqual(before.recommendation); expect(after.lastLocalScan).toBeUndefined();
    for (const id of ["structure", "connections", "knowledge"] as const) expect(after.dimensions[id]).toEqual(before.dimensions[id]);
    expect(healthBytes(f)).toEqual(bytes);
    expect(f.adapter.write.mock.calls.map(([path]) => path)).toEqual([expect.stringMatching(/\/recall\/cards\.pre-v5-[0-9a-f-]+\.json$/u),cardsPath]);
    expect(f.vault.read).toHaveBeenCalledTimes(3); expect(mocks.requestUrl).not.toHaveBeenCalled();
  });

  it("returns from the existing review route to Good without a Health scan", async () => {
    const f = await reviewFixture(); f.action("recall-reveal").click(); f.action("recall-easy").click();
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.complete).toBe(true));
    go(f.content, "health"); expect(recallCard(f).texts()).toContain("Good");
    expect(f.health.getState().snapshot?.lastLocalScan).toBeUndefined(); expect(healthBytes(f)).toEqual([]);
  });

  it("Again wakes Health at the due boundary with one timer, no polling or IO, and cleans up on navigation/close", async () => {
    const f = fixture(); vi.spyOn(Date, "now").mockReturnValue(200);
    await f.view.onOpen(); go(f.content, "health", true); await flush(); await f.product.refreshCards();
    await f.product.startSession(); f.time(200); f.product.revealAnswer(); await f.product.rate("again"); f.product.endSession();
    expect(recallCard(f).texts()).toContain("Good");
    expect(mocks.setTimeout).toHaveBeenLastCalledWith(expect.any(Function), 60_000);
    const wake = mocks.setTimeout.mock.calls.at(-1)![0], bytes = [...f.files];
    f.vault.read.mockClear(); f.vault.getMarkdownFiles.mockClear(); f.adapter.read.mockClear(); f.adapter.write.mockClear();
    f.time(60_199); expect(f.health.getState().snapshot?.dimensions.recall.state).toBe("good");
    f.time(60_200); vi.spyOn(Date, "now").mockReturnValue(60_200); mocks.setTimeout.mockClear(); wake();
    expect(recallCard(f).texts()).toContain("Review recommended"); expect(mocks.setTimeout).not.toHaveBeenCalled();
    expect([...f.files]).toEqual(bytes); expect(f.vault.read).not.toHaveBeenCalled(); expect(f.vault.getMarkdownFiles).not.toHaveBeenCalled();
    expect(f.adapter.read).not.toHaveBeenCalled(); expect(f.adapter.write).not.toHaveBeenCalled();
    await f.product.startSession(); f.product.revealAnswer(); await f.product.rate("again"); f.product.endSession();
    const scheduled = mocks.setTimeout.mock.calls.length;
    go(f.content, "semantic"); expect(mocks.clearTimeout).toHaveBeenCalledWith(1); expect(mocks.setTimeout).toHaveBeenCalledTimes(scheduled);
    go(f.content, "health"); expect(mocks.setTimeout).toHaveBeenCalledTimes(scheduled + 1);
    mocks.clearTimeout.mockClear(); await f.view.onClose(); expect(mocks.clearTimeout).toHaveBeenCalledWith(1);
    mocks.setTimeout.mockClear(); f.product.endSession(); expect(mocks.setTimeout).not.toHaveBeenCalled();
  });

  it("bounds a distant deadline and still wakes if the deadline is crossed while rendering", async () => {
    const f = fixture(); await f.product.initialize(); await f.product.refreshCards();
    const get = f.product.getSnapshot.bind(f.product);
    vi.spyOn(f.product, "getSnapshot").mockImplementation(() => ({ ...get(), nextDueAt: 3_000_000_000, globalNextDueAt: 3_000_000_000, globalSummary: { ...get().summary!, due: 0 }, summary: { ...get().summary!, due: 0 } }));
    vi.spyOn(Date, "now").mockReturnValue(100); await f.view.onOpen(); go(f.content, "health", true);
    expect(mocks.setTimeout).toHaveBeenLastCalledWith(expect.any(Function), 2_147_483_647);
    vi.spyOn(Date, "now").mockReturnValue(3_000_000_001); f.product.endSession();
    expect(mocks.setTimeout).toHaveBeenLastCalledWith(expect.any(Function), 0);
  });

  it("loads valid v1 on Health only, due/new in memory without migration writes", async () => {
    const card = legacyCandidate(); const raw = JSON.stringify({ version: 1, updatedAt: 10,
      cards: { [card.id]: { ...card, firstSeenAt: 10, lastSeenAt: 10, state: "active" } } });
    const f = fixture(raw); await f.view.onOpen(); go(f.content, "health", true); await flush();
    expect(recallCard(f).texts()).toContain("Review recommended"); expectRecallCounts(f.content, 1, 1);
    expect(f.health.getState().snapshot?.recall?.new).toBe(1); expect(f.files.get(cardsPath)).toBe(raw);
    expect(f.adapter.read.mock.calls.filter(([path]) => path === cardsPath)).toHaveLength(1);
    expect(f.adapter.write).not.toHaveBeenCalled(); expect(f.vault.read).not.toHaveBeenCalled(); expect(f.vault.getMarkdownFiles).not.toHaveBeenCalled();
  });

  it.each([200, 60_200])("restarts from persisted v2 with correct state at %s before visiting Recall", async (at) => {
    const first = fixture(); await first.view.onOpen(); await flush(); await first.product.refreshCards();
    await first.product.startSession(); first.time(200); first.product.revealAnswer(); await first.product.rate("again");
    const raw = first.files.get(cardsPath)!; await first.view.onClose(); first.health.dispose(); first.product.dispose();
    const f = fixture(raw); f.time(at); await f.view.onOpen(); go(f.content, "health", true); await flush();
    expect(recallCard(f).texts()).toContain(at === 200 ? "Good" : "Review recommended");
    expect(f.factory).toHaveBeenCalledTimes(1); expect(f.files.get(cardsPath)).toBe(raw);
    expect(f.vault.read).not.toHaveBeenCalled(); expect(f.vault.getMarkdownFiles).not.toHaveBeenCalled(); expect(f.adapter.write).not.toHaveBeenCalled();
  });

  it("explicit empty/retiring inventory shows No active cards, and later additions appear immediately", async () => {
    const f = fixture(); await f.view.onOpen(); go(f.content, "health", true); await flush(); f.vault.read.mockResolvedValue("No cards"); await f.product.refreshCards();
    expect(recallCard(f).texts()).toContain("No active cards"); expect(recallCard(f).texts()).not.toContain("Good");
    f.vault.read.mockResolvedValue("## Flashcards\nOne::Answer\nTwo::Answer"); f.time(200); await f.product.refreshCards();
    expectRecallCounts(f.content, 2, 2);
    f.vault.read.mockResolvedValue("## Flashcards\nTwo::Answer"); f.time(300); await f.product.refreshCards();
    expectRecallCounts(f.content, 1, 1); expect(healthBytes(f)).toEqual([]);
  });

  it.each(["{broken", '{"version":99}'])("isolates %s, keeps Health scan/Findings/Discover usable, and resets to Not enabled", async (raw) => {
    // Local analysis cooperatively yields through window.setTimeout; use real timers for that scan.
    vi.stubGlobal("window", { setTimeout, clearTimeout });
    const f = fixture(raw); await f.view.onOpen(); go(f.content, "health", true); await flush();
    expect(recallCard(f).texts()).toContain("Recall data needs recovery"); expect(f.health.getState().error).toBeUndefined();
    expect(f.content.action("recall-recover")).toBeUndefined(); expect(f.adapter.write).not.toHaveBeenCalled();
    await f.health.runLocalScan(); expect(f.health.getState().outcome?.findingsCommitted).toBe(true);
    go(f.content, "health"); go(f.content, "health"); expect(f.content.action("scan")).toBeDefined();
    go(f.content, "semantic"); expect(f.content.action("nav-home")).toBeDefined(); go(f.content, "health");
    const bytes = healthBytes(f), reads = f.vault.read.mock.calls.length; f.adapter.write.mockClear();
    f.action("dimension-recall").click(); expect(f.content.action("recall-recover")).toBeDefined();
    f.product.requestRecovery(); await f.product.recoverStorage(); go(f.content, "health");
    expect(recallCard(f).texts()).toContain("Not enabled"); expect(f.factory).toHaveBeenCalledTimes(2);
    expect(healthBytes(f)).toEqual(bytes); expect(f.vault.read).toHaveBeenCalledTimes(reads); expect(f.adapter.write).not.toHaveBeenCalled();
    expect([...f.files.values()]).toContain(raw);
  });

  it("read failure is Recall-specific and routes to existing Retry, never global Health recovery", async () => {
    const f = fixture("{}"); f.adapter.read.mockRejectedValue(new Error("PRIVATE credentials"));
    await f.view.onOpen(); go(f.content, "health", true); await flush();
    expect(recallCard(f).texts()).toContain("Recall data unavailable"); expect(f.action("scan").disabled).toBe(false);
    expect(f.content.texts()).not.toContain("PRIVATE"); expect(f.content.action("recover")).toBeUndefined();
    f.action("dimension-recall").click(); expect(f.content.action("recall-retry")).toBeDefined();
    expect(f.adapter.write).not.toHaveBeenCalled(); expect(f.vault.read).not.toHaveBeenCalled();
  });

  it("two Health views share one owner; close removes each subscriber/timer and plugin disposal unsubscribes the bridge", async () => {
    const f = fixture(); vi.spyOn(Date, "now").mockReturnValue(200);
    const other = new VeynrelHealthView({ app: f.app } as never, f.health, toolsFixture(), undefined, f.product);
    const content = other.contentEl as unknown as InstanceType<typeof mocks.Element>;
    await Promise.all([f.view.onOpen(), other.onOpen()]); go(f.content, "health"); go(content, "health"); await flush();
    await f.product.refreshCards(); expectRecallCounts(f.content, 1, 1); expectRecallCounts(content, 1, 1);
    expect(f.factory).toHaveBeenCalledTimes(1); expect(f.vault.read).toHaveBeenCalledTimes(1);
    await f.product.startSession(); f.time(200); f.product.revealAnswer(); await f.product.rate("again"); f.product.endSession();
    await f.view.onClose(); expectRecallCounts(content, 0, 1);
    f.time(60200); vi.spyOn(Date, "now").mockReturnValue(60200); mocks.setTimeout.mock.calls.at(-1)![0]();
    expectRecallCounts(content, 1, 1); expect(f.content.children).toEqual([]);
    await other.onClose();
    expect((f.health as unknown as { listeners: Set<unknown> }).listeners.size).toBe(0);
    f.health.dispose(); expect((f.product as unknown as { listeners: Set<unknown> }).listeners.size).toBe(0);
  });
});

describe("Recall workspace route and lazy composition", () => {
  it("registers without Recall IO, loads metadata on normal Health entry and reuses it across routes", async () => {
    const f = fixture(), plugin = { app: f.app, manifest: { id: "ai-knowledge-hub" }, registerView: vi.fn(), register: vi.fn(), addRibbonIcon: vi.fn(), addCommand: vi.fn() };
    Object.assign(f.vault, { on: vi.fn(), offref: vi.fn() });
    Object.assign(f.workspace, { on: vi.fn(), offref: vi.fn() });
    registerHealth(plugin as never, toolsFixture(), preferencesFixture().preferences);
    expect(plugin.registerView).toHaveBeenCalledTimes(1); expect(f.adapter.exists).not.toHaveBeenCalled();
    await f.view.onOpen(); go(f.content, "health", true); go(f.content, "health"); go(f.content, "health"); go(f.content, "semantic"); go(f.content, "health");
    await flush(); expect(f.factory).toHaveBeenCalledTimes(1);
    expect(f.adapter.exists.mock.calls.filter(([path]) => path === cardsPath)).toHaveLength(1);
    go(f.content, "home"); for (const page of ["check", "semantic", "tools", "recall", "batch"]) expect(f.content.action(`overview-${page}`)).toBeDefined();
    go(f.content, "recall"); await flush();
    expect(currentPage(f.content)).toBe("recall"); expect(f.factory).toHaveBeenCalledTimes(1);
    expect(f.content.texts()).toContain("Find flashcards"); expect(f.content.texts()).toContain("question::answer");
    expect(f.vault.read).not.toHaveBeenCalled(); expect(f.vault.getMarkdownFiles).toHaveBeenCalledTimes(1); expect(f.adapter.write).not.toHaveBeenCalled();
    expect(f.adapter.exists.mock.calls.filter(([path]) => path === cardsPath)).toHaveLength(1);
    await f.view.onClose(); await f.view.onOpen(); go(f.content, "health", true); expect(f.content.action("scan")).toBeDefined(); expect(f.content.action("recall-refresh")).toBeUndefined();
  });

  it.each(["onboarding", "health-recovery"])("%s preserves the correct navigation boundary and causes no Recall IO", async (kind) => {
    const f = fixture(undefined, kind !== "onboarding"); if (kind === "health-recovery") f.files.set(`${root}/findings.json`, "{");
    await f.view.onOpen(); go(f.content, "health", true); if(kind === "health-recovery") expect(f.content.action("nav-recall")).toBeUndefined(); else expect(f.content.action("nav-home")).toBeDefined(); expect(f.factory).not.toHaveBeenCalled();
  });

  it("closing another workspace tab preserves the session; entering Recall transfers surface ownership", async () => {
    const f = await reviewFixture(); f.action("recall-reveal").click();
    const other = new VeynrelHealthView({ app: f.app } as never, f.health, toolsFixture(), undefined, f.product);
    const content = other.contentEl as unknown as InstanceType<typeof mocks.Element>;
    await other.onOpen(); await other.onClose();
    expect(f.product.getSnapshot().session?.revealed).toBe(true); expect(f.content.texts()).toContain("SECRET ANSWER");
    await other.onOpen(); go(content, "recall");
    expect(currentPage(f.content)).toBe("health"); expect(f.content.texts()).not.toContain("SECRET ANSWER");
    expect(f.product.getSnapshot().session).toBeUndefined(); content.action("recall-start")!.click(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
    await f.view.onClose(); expect(f.product.getSnapshot().session?.card).toBeDefined();
    expect(f.factory).toHaveBeenCalledTimes(1); expect(f.vault.read).toHaveBeenCalledTimes(3);
    await other.onClose(); expect(f.product.getSnapshot().session).toBeUndefined();
  });

  it("wakes an idle overview at its next due time and removes the wakeup on navigation", async () => {
    const f = await reviewFixture(); f.action("recall-reveal").click(); f.action("recall-again").click();
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.complete).toBe(true));
    const dueAt = f.product.getSnapshot().nextDueAt!; vi.spyOn(Date, "now").mockReturnValue(200);
    f.action("recall-back").click(); expect(mocks.setTimeout).toHaveBeenLastCalledWith(expect.any(Function), dueAt - 200);
    const calls = mocks.setTimeout.mock.calls;
    const wake = calls[calls.length - 1][0];
    f.time(dueAt); vi.spyOn(Date, "now").mockReturnValue(dueAt); wake();
    expect(f.content.action("recall-start")).toBeDefined(); go(f.content, "health");
    expect(mocks.clearTimeout).toHaveBeenCalledWith(1);
  });

  it("first Find click alone scans, updates counts and exposes Start review", async () => {
    const f = fixture(); await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    const entered = gate(), hold = gate(); f.vault.read.mockImplementationOnce(async () => { entered.release(); await hold.promise; return "## Flashcards\nQuestion::SECRET ANSWER"; });
    f.action("recall-refresh").click(); await entered.promise;
    expect(f.action("recall-refresh").disabled).toBe(true); expect(f.content.texts()).toContain("Scanning flashcards…");
    hold.release(); await vi.waitFor(() => expect(f.content.action("recall-start")).toBeDefined());
    expect(f.product.getSnapshot().summary).toMatchObject({ due: 1, new: 1, active: 1 }); expect(f.vault.read).toHaveBeenCalledTimes(1);
    expect(f.content.texts()).toContain("Active cards found: 1."); expect(mocks.requestUrl).not.toHaveBeenCalled();
  });
});

describe("Recall question/reveal/rate surface", () => {
  it("does not render the answer anywhere before reveal, then shows exactly four real previews and focuses each transition", async () => {
    const f = await reviewFixture();
    expect(f.content.texts()).toContain("Question"); expect(f.content.texts()).not.toContain("SECRET ANSWER");
    expect(f.content.action("recall-good")).toBeUndefined(); expect(f.content.action("recall-refresh")).toBeUndefined();
    expect(f.content.ownerDocument.activeElement?.attrs["data-recall-question"]).toBe("true");
    f.action("recall-reveal").focus(); f.action("recall-reveal").click();
    expect(f.content.texts()).toContain("SECRET ANSWER"); expect(f.content.ownerDocument.activeElement?.attrs["data-recall-answer"]).toBe("true");
    const id = f.product.getSnapshot().session!.card!.id, previews = f.service().previewCard(id, 200);
    for (const rating of ["again", "hard", "good", "easy"] as const) expect(f.action(`recall-${rating}`).texts()).toContain(formatRecallInterval(previews[rating].intervalMs));
    expect(f.action("recall-hard").texts()).toContain("5 min 30 sec");
    f.time(20_000); f.action("recall-good").click(); await vi.waitFor(() => expect(f.content.texts()).toContain("You're caught up"));
    expect(f.service().getCard(id)?.schedule).toEqual(previews.good.schedule);
    expect(f.content.texts()).toContain("Reviewed this session: 1"); expect(f.content.texts()).not.toContain("SECRET ANSWER");
    f.action("recall-back").click(); expect(f.content.action("recall-refresh")).toBeDefined(); expect(f.content.texts()).toContain("Next review:");
  });

  it("focuses the next question only after durable success and blocks duplicate ratings", async () => {
    const f = fixture(); f.vault.read.mockResolvedValue("## Flashcards\nOne::ANSWER ONE\nTwo::ANSWER TWO");
    await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush(); await f.product.refreshCards(); f.action("recall-start").click(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
    const id = f.product.getSnapshot().session!.card!.id; f.time(200); f.action("recall-reveal").click();
    const good = f.action("recall-good"), easy = f.action("recall-easy"), entered = gate(), hold = gate(), write = f.adapter.write;
    f.adapter.write = vi.fn(async (path, raw) => { entered.release(); await hold.promise; await write(path, raw); });
    good.click(); easy.click(); await entered.promise;
    expect(f.action("recall-good").disabled).toBe(true); expect(f.product.getSnapshot().session?.card?.id).toBe(id);
    hold.release(); await vi.waitFor(() => expect(f.product.getSnapshot().session?.reviewed).toBe(1));
    expect(f.product.getSnapshot().session?.card?.id).not.toBe(id); expect(f.adapter.write.mock.calls.map(([path]) => path)).toEqual([expect.stringMatching(/\/recall\/cards\.pre-v5-[0-9a-f-]+\.json$/u),cardsPath]);
    expect(f.content.ownerDocument.activeElement?.attrs["data-recall-question"]).toBe("true");
    expect(f.content.texts()).not.toContain("ANSWER");
  });

  it("failed persistence keeps answer/card/count visible and offers scoped recovery", async () => {
    const f = await reviewFixture(); f.action("recall-reveal").click(); f.adapter.write.mockRejectedValueOnce(new Error("PRIVATE"));
    f.action("recall-good").click(); await vi.waitFor(() => expect(f.content.action("recall-retry")).toBeDefined());
    expect(f.content.texts()).toContain("Couldn't save this review."); expect(f.content.texts()).toContain("SECRET ANSWER");
    expect(f.content.texts()).toContain("Reviewed this session: 0"); expect(f.content.texts()).not.toContain("PRIVATE");
    expect(f.action("recall-good").disabled).toBe(true); go(f.content, "health"); expect(f.content.action("scan")).toBeDefined();
  });

  it.each(["navigate", "close"])("%s while saving never restores the old session surface", async (leave) => {
    const f = await reviewFixture(); f.action("recall-reveal").click(); const entered = gate(), hold = gate(), write = f.adapter.write;
    f.adapter.write = vi.fn(async (path, raw) => { entered.release(); await hold.promise; await write(path, raw); });
    f.action("recall-easy").click(); await entered.promise;
    if (leave === "navigate") go(f.content, "semantic"); else { await f.view.onClose(); await f.view.onOpen(); go(f.content, "health", true); }
    hold.release(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
    expect(f.content.texts()).not.toContain("SECRET ANSWER"); expect(f.content.action("recall-back")).toBeUndefined();
    go(f.content, "recall"); expect(f.content.action("recall-reveal")).toBeUndefined(); expect(f.product.getSnapshot().session).toBeUndefined();
    expect(f.service().listCards()[0].schedule.reviewCount).toBe(1);
  });

  it("source navigation validates paths at click time and a missing note never blocks a rating", async () => {
    const f = await reviewFixture(); f.open.mockImplementation((path) => openHealthNote(f.app, path));
    f.vault.getAbstractFileByPath.mockReturnValue(new mocks.TFile()); f.action("recall-source").click(); await flush(); expect(f.openFile).toHaveBeenCalledTimes(1);
    f.vault.getAbstractFileByPath.mockReturnValue(null); f.action("recall-source").click(); await flush(); expect(f.content.texts()).toContain("This note is no longer available.");
    expect(await openHealthNote(f.app, "../escape.md")).toBe(false); expect(await openHealthNote(f.app, "Private/Config/hidden.md")).toBe(false);
    f.action("recall-reveal").click(); f.action("recall-easy").click(); await vi.waitFor(() => expect(f.product.getSnapshot().session?.reviewed).toBe(1));
  });
});

describe("Recall keyboard boundaries", () => {
  it.each([["1", "again"], ["2", "hard"], ["3", "good"], ["4", "easy"]] as const)("%s activates %s only after reveal with review focus", async (key, rating) => {
    const f = await reviewFixture(), rate = vi.spyOn(f.product, "rate");
    f.content.ownerDocument.activeElement!.key(key); expect(rate).not.toHaveBeenCalled();
    // Reveal uses a real button's native activation; no document-wide Space/Enter interception.
    f.action("recall-reveal").click(); f.content.ownerDocument.activeElement!.key(key);
    expect(rate).toHaveBeenCalledExactlyOnceWith(rating);
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.reviewed).toBe(1));
  });

  it("ignores modified/editable/outside-focus/repeated keys and unregisters detached review listeners", async () => {
    const f = await reviewFixture(); f.action("recall-reveal").click(); const rate = vi.spyOn(f.product, "rate");
    const answer = f.content.ownerDocument.activeElement!, review = answer.parent!.parent!;
    for (const flag of ["ctrlKey", "metaKey", "altKey", "shiftKey", "repeat"]) answer.key("3", { [flag]: true });
    for (const tag of ["input", "textarea", "select"]) { const input = review.createEl(tag); input.focus(); input.key("3"); }
    const edit = review.createDiv({ attr: { contenteditable: "true" } }).createSpan(); edit.focus(); edit.key("3");
    f.action("nav-home").focus(); answer.key("3"); expect(rate).not.toHaveBeenCalled();
    go(f.content, "health"); expect(review.listeners.get("keydown")?.size).toBe(0);
    answer.focus(); answer.key("3"); expect(rate).not.toHaveBeenCalled();
    go(f.content, "recall"); f.action("recall-start").click(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false)); f.action("recall-reveal").click();
    const nextReview = f.content.ownerDocument.activeElement!.parent!.parent!; await f.view.onClose();
    expect(nextReview.listeners.get("keydown")?.size).toBe(0);
  });

  it("ignores rating shortcuts while a write is pending", async () => {
    const f = await reviewFixture(); f.action("recall-reveal").click(); const entered = gate(), hold = gate(), write = f.adapter.write;
    f.adapter.write = vi.fn(async (path, raw) => { entered.release(); await hold.promise; await write(path, raw); });
    f.action("recall-good").click(); await entered.promise; f.action("recall-easy").focus(); f.action("recall-easy").key("4");
    expect(f.adapter.write).toHaveBeenCalledTimes(1); hold.release(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
  });
});

describe("Recall recovery and presentation", () => {
  it("opens migrated v1 cards as due/new without writing, then writes v5 on the first UI rating", async () => {
    const card = legacyCandidate();
    const f = fixture(JSON.stringify({ version: 1, updatedAt: 10,
      cards: { [card.id]: { ...card, firstSeenAt: 10, lastSeenAt: 10, state: "active" } } }));
    await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    f.vault.read.mockResolvedValue("## Flashcards\nQ::A");
    expect(f.product.getSnapshot().summary).toMatchObject({ due: 1, new: 1 });
    expect(f.content.action("recall-recover")).toBeUndefined(); expect(f.adapter.write).not.toHaveBeenCalled();
    f.action("recall-start").click(); await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false)); f.action("recall-reveal").click(); f.action("recall-easy").click();
    await vi.waitFor(() => expect(f.content.texts()).toContain("You're caught up"));
    expect(JSON.parse(f.files.get(cardsPath)!) as unknown).toMatchObject({ version: 5 });
    expect(f.vault.read).toHaveBeenCalledTimes(2); expect(f.vault.getMarkdownFiles).toHaveBeenCalledTimes(1);
  });

  it.each(["{broken", '{"version":99}'])("scopes recovery to Recall and requires confirmation before moving %s", async (raw) => {
    const f = fixture(raw); await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    expect(f.content.texts()).toContain("Recall data needs recovery"); expect(f.content.action("recall-refresh")).toBeUndefined();
    go(f.content, "health"); go(f.content, "health"); expect(f.content.action("scan")).toBeDefined();
    go(f.content, "semantic"); expect(f.content.action("recall-recover")).toBeUndefined();
    go(f.content, "recall"); f.action("recall-recover").click();
    expect(f.content.texts()).toContain("Learned scheduling state will not automatically transfer"); expect(f.adapter.rename).not.toHaveBeenCalled();
    f.action("recall-cancel-recovery").click(); expect(f.files.get(cardsPath)).toBe(raw);
    f.action("recall-recover").click(); f.action("recall-confirm-recovery").click(); await vi.waitFor(() => expect(f.content.texts()).toContain("Find flashcards"));
    expect(f.files.get(cardsPath)).toBeUndefined(); expect(f.vault.read).not.toHaveBeenCalled(); expect(f.adapter.write).not.toHaveBeenCalled();
  });

  it("shows recovery failure without a new writable surface", async () => {
    const f = fixture("{"); await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    f.adapter.rename.mockRejectedValueOnce(new Error("PRIVATE")); f.action("recall-recover").click(); f.action("recall-confirm-recovery").click();
    await vi.waitFor(() => expect(f.content.texts()).toContain("Couldn't reset Recall data."));
    expect(f.content.action("recall-refresh")).toBeUndefined(); expect(f.files.get(cardsPath)).toBe("{"); expect(f.content.texts()).not.toContain("PRIVATE");
  });

  it.each(["en", "ru"] as const)("renders complete localized review copy in %s with semantic buttons/live status", async (language) => {
    setLanguage(language); const f = await reviewFixture(); f.action("recall-reveal").click();
    expect(f.content.texts()).not.toContain("@recall.");
    expect(f.action("recall-hard").texts()).toContain(language === "en" ? "5 min 30 sec" : "5 мин 30 с");
    for (const rating of ["again", "hard", "good", "easy"] as RecallRating[]) expect(f.action(`recall-${rating}`).tag).toBe("button");
    expect(f.content.all().find((element) => element.attrs.role === "status")?.attrs["aria-live"]).toBe("polite");
    expect(f.content.all().find((element) => element.cls.includes("veynrel-recall"))?.attrs["aria-busy"]).toBe("false");
  });

  it("distinguishes complete empty inventory from partial absence", async () => {
    const f = fixture(); await f.product.initialize(); f.vault.read.mockResolvedValue("No cards"); await f.product.refreshCards();
    expect(recallViewModel(f.product.getSnapshot()).emptyTitle).toBe("No flashcards found");
    f.vault.read.mockRejectedValueOnce(new Error("PRIVATE")); await f.product.refreshCards();
    const model = recallViewModel(f.product.getSnapshot()); expect(model.emptyTitle).toBe("No cards available"); expect(model.status).toContain("incomplete");
    await f.view.onOpen(); go(f.content, "health", true); go(f.content, "recall"); await flush();
    expect(f.content.querySelector("[data-workspace-message]")?.texts()).toContain("incomplete");
    await f.view.onClose();
  });

  it.each([[1_000, "1 sec"], [60_000, "1 min"], [330_000, "5 min 30 sec"], [600_000, "10 min"], [10_800_000, "3 h"], [345_600_000, "4 days"]])("formats %s milliseconds as %s", (ms, expected) => expect(formatRecallInterval(Number(ms))).toBe(expected));

  it.each([[1, "1 день"], [2, "2 дня"], [5, "5 дней"], [21, "21 день"]])("uses Russian plural forms for %s days", (days, expected) => {
    setLanguage("ru"); expect(formatRecallInterval(Number(days) * 86_400_000)).toBe(expected);
  });
});

it("keeps the active Recall controls across identical workspace events and refreshes a changed source", async () => {
  const f=fixture(undefined,true,true);
  await f.view.onOpen();
  go(f.content,"recall");
  await flush();
  const button=f.action("recall-authoring-create");
  expect(button).toBeDefined();
  const changed=f.workspaceOn.mock.calls.find(([key])=>key==="layout-change")![1];
  changed();
  expect(f.action("recall-authoring-create")).toBe(button);
  vi.spyOn(f.app.workspace,"getActiveFile").mockReturnValue(null);
  changed();
  expect(f.content.action("recall-authoring-create")).not.toBe(button);
  await f.view.onClose();
});

describe("Home study shortcuts", () => {
  async function home() {
    const f = fixture();
    f.vault.read.mockResolvedValue("## Flashcards\n#flashcards/maps North?::SECRET ANSWER\n#flashcards/sky East?::SUN");
    await f.view.onOpen();
    await f.product.initialize();
    await f.product.refreshCards();
    go(f.content, "home");
    return f;
  }

  it("R21-07 opens with current scope, one focus and no redundant dashboard or authoring projection", async () => {
    const f = fixture(undefined, true, true);
    f.vault.read.mockResolvedValue("## Flashcards\n#flashcards/sun Ray?::Sunlight\n#flashcards/rock Rock?::Sandstone");
    await f.view.onOpen();
    await f.product.initialize();
    await f.product.refreshCards();
    f.product.setScope({tag:"flashcards/sun"});
    const read=vi.spyOn(f.product, "getSnapshot");
    const focus=vi.spyOn(mocks.Element.prototype, "focus");
    const plurals=vi.spyOn(Intl.PluralRules.prototype, "select");
    f.action("overview-recall").click();
    expect(currentPage(f.content)).toBe("recall");
    expect(f.content.ownerDocument.activeElement?.getAttribute("data-health-heading")).toBe("true");
    expect(focus).toHaveBeenCalledTimes(1);
    expect(f.action("recall-start").disabled).toBe(false);
    expect(f.content.texts()).toContain("flashcards/sun");
    expect(read.mock.calls.length).toBeLessThanOrEqual(3);
    expect(plurals).not.toHaveBeenCalled();
    read.mockRestore(); focus.mockRestore(); plurals.mockRestore();
    f.action("recall-authoring-create").click();
    expect(f.authoring!.getSnapshot().tags).toContain("flashcards/rock");
    await f.view.onClose();
  });

  it("keeps the home scroll and keyboard origin when leaving Recall emits synchronously", async () => {
    const f = await home();
    const owner = Object.assign(f.content, {scrollTop:137});
    f.action("overview-recall").focus();
    f.action("overview-recall").click();
    expect(owner.scrollTop).toBe(0);
    f.action("nav-home").click();
    expect(owner.scrollTop).toBe(137);
    expect(owner.ownerDocument.activeElement).toBe(f.action("overview-recall"));
    await f.view.onClose();
  });

  describe.each(["library", "overview"])("R26-G05-UNDO-01 · %s", (route) => {
    async function start() {
      const f = await home();
      if (route === "library") {
        f.action("overview-recall").click();
        f.action("recall-start").click();
      } else {
        f.action("overview-study").click();
      }
      await vi.waitFor(() => expect(f.content.action("recall-reveal")).toBeDefined());
      expect(f.product.getSnapshot().session?.planned).toBe(route === "library" ? undefined : 2);
      async function grade(rating: RecallRating) {
        f.action("recall-reveal").click();
        f.action(`recall-${rating}`).click();
        await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
      }
      return { ...f, grade };
    }

    describe.each([0, 1])("after %i previous grades", (reviewed) => {
      it.each(["again", "hard", "good", "easy"] as const)("restores the question after %s", async (rating) => {
        const f = await start();
        try {
          if (reviewed) await f.grade("good");
          const before = f.product.getSnapshot(), cards = f.service().listCards();
          const card = before.session!.card!;
          await f.grade(rating);
          const rated = f.product.getSnapshot();
          expect(rated.session).toMatchObject({ reviewed: reviewed + 1, complete: reviewed === 1 });
          expect(rated.session?.card?.id).not.toBe(card.id);
          expect(f.product.history().memory.events.at(-1)).toMatchObject({ card: card.id, rating, mode: "review" });
          expect(f.service().listCards()).not.toEqual(cards);

          f.action("recall-undo").click();
          await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
          const restored = f.product.getSnapshot();
          expect(f.service().listCards()).toEqual(cards);
          expect(restored.summary).toEqual(before.summary);
          expect(restored.undoId).toBeUndefined();
          expect(restored.session).toEqual(before.session);
          const question = f.content.querySelector("[data-recall-question]");
          expect(question?.text).toBe(card.question);
          expect(f.content.ownerDocument.activeElement).toBe(question);
          expect(f.content.querySelector("[data-recall-answer]")).toBeUndefined();
          expect(f.action("recall-reveal").disabled).toBe(false);
        } finally { await f.view.onClose(); }
      });
    });

    it("applies a double click and a replayed Undo only once", async () => {
      const f = await start();
      try {
        const before = f.product.getSnapshot().session;
        await f.grade("hard");
        const id = f.product.getSnapshot().undoId!, undo = f.action("recall-undo");
        f.adapter.write.mockClear();
        undo.click(); undo.click();
        await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
        await f.product.undoRating(id);
        expect(f.adapter.write.mock.calls.map(([path]) => path)).toEqual([`${recallRoot}/cards.previous.json`, cardsPath]);
        expect(f.product.getSnapshot().session).toEqual(before);
        expect(f.content.action("recall-undo")).toBeUndefined();
        expect(f.product.getSnapshot().error).toBeUndefined();
        expect(f.content.ownerDocument.activeElement).toBe(f.content.querySelector("[data-recall-question]"));
      } finally { await f.view.onClose(); }
    });

    it.each(["grade", "undo"])("keeps the committed schedule if the %s write fails", async (operation) => {
      const f = await start();
      try {
        await f.grade("easy");
        if (operation === "grade") f.action("recall-reveal").click();
        const before = f.product.getSnapshot(), bytes = f.files.get(cardsPath);
        const write = f.adapter.write.getMockImplementation()!;
        // Let the rolling backup succeed and fail the primary write.
        f.adapter.write.mockImplementationOnce(write).mockRejectedValueOnce(new Error("EIO"));
        f.action(operation === "grade" ? "recall-good" : "recall-undo").click();
        await vi.waitFor(() => expect(f.product.getSnapshot().loadState).toBe("unavailable"));
        expect(f.product.getSnapshot()).toMatchObject({ session: before.session, error: "review" });
        expect(f.adapter.write.mock.calls.at(-1)?.[0]).toBe(cardsPath);
        expect(f.files.get(cardsPath)).toBe(bytes);
        await f.product.retryLoad();
        expect(f.product.getSnapshot().undoId).toBe(before.undoId);
        await f.product.undoRating(before.undoId!);
        expect(f.product.getSnapshot().summary?.due).toBe(2);
        expect(f.product.getSnapshot().session).toBeUndefined();
      } finally { await f.view.onClose(); }
    });

    it("does not reopen a lesson closed during Undo", async () => {
      const f = await start(), entered = gate(), hold = gate();
      try {
        const cards = f.service().listCards();
        await f.grade("good");
        const write = f.adapter.write.getMockImplementation()!;
        f.adapter.write.mockImplementationOnce(write).mockImplementationOnce(async (path, raw) => {
          entered.release(); await hold.promise; await write(path, raw);
        });
        f.action("recall-undo").click();
        await entered.promise;
        f.action("recall-back").click();
        expect(f.product.getSnapshot().session).toBeUndefined();
        hold.release();
        await vi.waitFor(() => expect(f.product.getSnapshot().reviewSaving).toBe(false));
        expect(f.service().listCards()).toEqual(cards);
        expect(f.product.getSnapshot().session).toBeUndefined();
        expect(f.content.action("recall-reveal")).toBeUndefined();
      } finally { hold.release(); await f.view.onClose(); }
    });
  });

  it("uses the current scope and existing study plan when entering the library", async () => {
    const f = await home();
    f.product.setScope({tag:"flashcards/maps"});
    const plan = f.product.studyPlan(), initial = f.product.getSnapshot();
    expect(plan?.available).toBe(1);
    expect(f.content.texts()).toContain("flashcards/maps");
    f.vault.read.mockClear();
    f.action("overview-recall").click();
    expect(currentPage(f.content)).toBe("recall");
    expect(f.product.studyPlan()).toBe(plan);
    expect(f.product.getSnapshot().summary).toEqual(initial.summary);
    expect(f.product.getSnapshot().scope).toEqual(initial.scope);
    expect(f.vault.read).not.toHaveBeenCalled();
    await f.view.onClose();
  });

  it("uses three actions to commit exactly one grade and a fourth to restore the same question", async () => {
    const f = await home();
    const before = f.service().listCards();
    const start = f.action("overview-study");
    start.click(); start.click();
    await vi.waitFor(() => expect(f.content.action("recall-reveal")).toBeDefined());
    const id = f.product.getSnapshot().session!.card!.id;
    expect(f.product.getSnapshot().session?.planned).toBe(2);
    expect(f.content.texts()).not.toContain("SECRET ANSWER");
    expect(f.content.action("recall-good")).toBeUndefined();
    const prompt = f.content.ownerDocument.activeElement!;
    prompt.key(" ", {repeat:true}); prompt.key(" ", {isComposing:true});
    expect(f.product.getSnapshot().session?.revealed).toBe(false);
    prompt.key(" ");
    f.time(200);
    const good = f.action("recall-good");
    good.click(); good.click();
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.reviewed).toBe(1));
    expect(f.service().listCards().filter(c => c.schedule.reviewCount)).toHaveLength(1);
    expect(f.product.getSnapshot().session?.card?.id).not.toBe(id);
    f.action("recall-undo").click();
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.reviewed).toBe(0));
    expect(f.product.getSnapshot().session?.card?.id).toBe(id);
    expect(f.service().listCards()).toEqual(before);
    expect(f.product.getSnapshot().undoId).toBeUndefined();
    await f.view.onClose();
  });

  it("preserves the selected topic, paused card and focus, including Undo at completion", async () => {
    const f = await home();
    f.action("overview-topic-0").click();
    await vi.waitFor(() => expect(f.content.action("recall-reveal")).toBeDefined());
    const first = f.product.getSnapshot();
    expect(first.scope?.tag).toBe("flashcards/maps");
    expect(first.session?.planned).toBe(1);
    f.action("recall-pause-home").click();
    expect(f.content.texts()).not.toContain("SECRET ANSWER");
    expect(f.content.action("overview-topic-1")).toBeUndefined();
    f.action("overview-study").click();
    expect(f.product.getSnapshot().session?.card).toEqual(first.session?.card);
    expect(f.content.ownerDocument.activeElement!.attrs["data-recall-question"]).toBe("true");
    f.action("recall-reveal").click(); f.action("recall-good").click();
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.complete).toBe(true));
    f.action("recall-undo").click();
    await vi.waitFor(() => expect(f.product.getSnapshot().session?.card).toEqual(first.session?.card));
    expect(f.product.getSnapshot().summary?.due).toBe(1);
    expect(f.product.getSnapshot().globalSummary?.due).toBe(2);
    await f.view.onClose();
  });

  it("keeps direction filters read-only and protects a suspended card from quick start", async () => {
    const f = await home();
    const card = f.service().listCards()[0];
    const { memory, revision } = f.product.history();
    await f.product.configureStudy({ ...memory, suspended: [card.id] }, revision);
    expect(f.product.getSnapshot().summary?.due).toBe(2);
    expect(f.product.studyPlan()?.available).toBe(1);
    f.product.setScope({kind:"vocabulary", direction:"reverse"});
    expect(f.product.studyPlan()?.available).toBe(0);
    expect(f.product.getSnapshot().summary?.due).toBe(0);
    await f.product.startSession(1);
    expect(f.product.getSnapshot().session).toBeUndefined();
    expect(f.product.getSnapshot().globalSummary?.due).toBe(2);
    await f.view.onClose();
  });

  it("discards stale starts and caps a temporary session without changing policy or deadlines", async () => {
    const f = await home();
    const start = f.action("overview-study"), before = f.product.getSnapshot();
    const plan = f.product.studyPlan();
    expect(plan?.available).toBe(2);
    expect(f.product.studyPlan()).toBe(plan);
    f.product.setScope({tag:"flashcards/sky"});
    start.click();
    expect(f.product.getSnapshot().session).toBeUndefined();
    expect(f.product.studyPlan()?.available).toBe(1);
    f.product.setScope({});
    await f.product.startSession(1);
    const now = f.product.getSnapshot();
    expect(now.session?.planned).toBe(1);
    expect(now.policy).toEqual(before.policy);
    expect(now.summary).toEqual(before.summary);
    await f.view.onClose();
  });
});

it("R21-07 focuses the connected title once before form layout and enables start within the click", async () => {
  const f = fixture(undefined, true, true);
  await f.view.onOpen();
  await f.product.initialize();
  await f.product.refreshCards();
  const origin = f.action("overview-recall");
  origin.focus();
  const trace: boolean[] = [];
  const doc = f.content.ownerDocument;
  doc.onFocus = target => {
    trace.push(target.attrs["data-health-heading"] === "true" && f.content.contains(target) && !f.content.action("recall-start"));
  };
  try { origin.click(); } finally { delete doc.onFocus; }
  expect(f.action("recall-start").disabled).toBe(false);
  expect(f.content.ownerDocument.activeElement?.getAttribute("data-health-heading")).toBe("true");
  expect(trace).toEqual([true]);
  f.action("recall-start").click();
  await vi.waitFor(() => expect(f.content.querySelector("[data-recall-question]")).toBeDefined());
  await f.view.onClose();
});
