import { FuzzySuggestModal, Modal, setIcon, type App } from "obsidian";
import { currentLanguage, t } from "../../i18n";
import { healthButton } from "../ui/renderHealthHome";
import { openHealthNote } from "../obsidian/openHealthNote";
import { semanticFamilies } from "../workbench/workbenchFamilies";
import type { SemanticGlobalMapPort } from "../semanticGlobalMapPort";
import type { VaultScopeIndex } from "../workspace/vaultScope";
import { limits, rank, stopwords, type Issue, type Metric, type Rank, type Script } from "./extract";
import { ObsidianPortraitSource } from "./obsidianSource";
import {
  confirmedText,
  occurrences,
  scanPortrait,
  type PortraitOptions,
  type PortraitSnapshot,
  type RecordEntry
} from "./portraitScan";

const tr = (en: string, ru: string) => (currentLanguage() === "ru" ? ru : en);
const fmt = (n: number) => n.toLocaleString(currentLanguage());
const tabs = ["summary", "words", "phrases", "topics", "stats"] as const;
type Tab = (typeof tabs)[number];
const tabName = (tab: Tab) =>
  ({
    summary: tr("Summary", "Сводка"),
    words: tr("Words", "Слова"),
    phrases: tr("Phrases", "Фразы"),
    topics: tr("Topics", "Темы"),
    stats: tr("Statistics", "Статистика")
  })[tab];
const counts = () => tr("Occurrences", "Употребления");
const docs = () => tr("Notes", "Заметки");
const pageSize = 12;
const label = (reason: Issue) =>
  ({
    read: tr("Source unavailable", "Источник недоступен"),
    syntax: tr("Unsupported or incomplete markup", "Неподдерживаемая или незакрытая разметка"),
    excluded: tr("Exclusion rule", "Правило исключения"),
    metadata: tr("Metadata unavailable", "Метаданные недоступны"),
    tag: tr("Outside exact tag", "Вне выбранного тега"),
    limit: tr("Analysis limit", "Лимит анализа")
  })[reason];
const button = (parent: HTMLElement, name: string, fn: () => void, id: string, primary = false) =>
  healthButton(parent, name, fn, "portrait-" + id, false, primary);
function panel(parent: HTMLElement, name: string, hint?: string, icon?: string) {
  const el = parent.createEl("section", { cls: "veynrel-portrait-card" });
  const head = el.createEl("h3", { text: name });
  if (icon) setIcon(head.createSpan({ cls: "veynrel-portrait-icon" }), icon);
  if (hint) el.createEl("p", { cls: "veynrel-portrait-muted", text: hint });
  return el;
}
function pager(parent: HTMLElement, total: number, page: number, size: number, go: (page: number) => void) {
  const row = parent.createDiv({ cls: "veynrel-portrait-pager" });
  row.createSpan({ text: total ? page * size + 1 + "–" + Math.min(total, (page + 1) * size) + " / " + fmt(total) : "0" });
  button(row, tr("Back", "Назад"), () => go(page - 1), "prev").disabled = page === 0;
  button(row, tr("Next", "Далее"), () => go(page + 1), "next").disabled = (page + 1) * size >= total;
}
function select<T extends string>(parent: HTMLElement, name: string, options: [T, string][], value: T, change: (v: T) => void) {
  const field = parent.createEl("label", { cls: "veynrel-portrait-field", text: name });
  const el = field.createEl("select", { attr: { "aria-label": name } });
  for (const [id, title] of options) el.createEl("option", { text: title, value: id });
  el.value = value;
  el.addEventListener("change", () => change(el.value as T));
}
type Detail = { key: string; paths?: readonly string[]; page: number; scroll: number; focus?: string | null };
export class PortraitView {
  readonly element: HTMLElement;
  private source: ObsidianPortraitSource;
  private options: PortraitOptions;
  private snapshot?: PortraitSnapshot;
  private controller?: AbortController;
  private disposed = false;
  private epoch = 0;
  private phase: "idle" | "scanning" | "ready" | "partial" | "stale" | "error" | "cancelled" = "idle";
  private progress = 0;
  private tab: Tab = "summary";
  private metric: Metric = "count";
  private query = "";
  private page = 0;
  private length = 2;
  private minDocs = 1;
  private minCount = 2;
  private hideStops = true;
  private filters = false;
  private groupPages = new Map<string, number>();
  private detail?: Detail;
  private sorted?: Rank[];
  private dialog?: Modal;
  private stopFamily?: () => void;
  constructor(
    private app: App,
    parent: HTMLElement,
    private scroll: HTMLElement,
    private scope: VaultScopeIndex,
    profile: string,
    private families: () => SemanticGlobalMapPort | undefined,
    private semantics: () => void,
    registry: () => string | null | undefined
  ) {
    this.element = parent.createDiv({ cls: "veynrel-portrait" });
    this.source = new ObsidianPortraitSource(app, () => this.invalidate(), registry);
    this.options = {
      folder: scope.selection.kind === "folder" ? scope.selection.path : "",
      tag: "",
      exclude: "",
      script: "all",
      quotes: false,
      profile
    };
    this.stopFamily = this.families()?.subscribe(() => this.refreshTopics());
    this.render();
  }
  dispose() {
    this.disposed = true;
    this.controller?.abort();
    this.epoch++;
    this.dialog?.close();
    this.stopFamily?.();
    this.source.dispose();
  }
  updateProfile(profile: string) {
    if (profile !== this.options.profile) this.policy({ profile });
  }
  refreshTopics() {
    if (this.tab === "topics" && this.snapshot) {
      this.detail = undefined;
      this.render();
    }
  }
  private invalidate() {
    if ((!this.controller && !this.sameScope()) || this.phase === "stale") return;
    this.controller?.abort();
    this.controller = undefined;
    this.phase = "stale";
    if (this.detail?.paths) this.detail = undefined;
    this.render();
  }
  private policy(patch: Partial<PortraitOptions>) {
    Object.assign(this.options, patch);
    this.controller?.abort();
    this.controller = undefined;
    this.phase = "idle";
    this.page = 0;
    this.detail = undefined;
    this.render();
  }
  private async scan() {
    this.controller?.abort();
    const own = new AbortController();
    this.controller = own;
    this.phase = "scanning";
    this.progress = 0;
    this.detail = undefined;
    this.render();
    try {
      await this.source.prepare();
      if (own.signal.aborted) return;
      const next = await scanPortrait(this.source, { ...this.options }, this.snapshot, own.signal, (n) => {
        this.progress = n;
        this.element.querySelector(".veynrel-portrait-status")?.setText(this.status());
      });
      if (this.controller !== own || this.disposed) return;
      this.snapshot = next;
      this.page = 0;
      this.sorted = undefined;
      this.phase = next.failed && !next.files.size ? "error" : next.unknown || next.failed ? "partial" : "ready";
    } catch {
      if (this.controller !== own || this.disposed) return;
      this.phase = "error";
      this.snapshot = undefined;
    }
    this.controller = undefined;
    this.render();
  }
  private status() {
    const s = this.snapshot;
    const state = {
      idle: tr("Not analyzed", "Ещё не анализировали"),
      scanning: tr("Analyzing", "Идёт анализ") + " · " + fmt(this.progress),
      stale: tr("Sources changed · refresh", "Источники изменились · обновите анализ"),
      cancelled: tr("Analysis cancelled", "Анализ отменён"),
      partial: tr("Partial result", "Неполный результат"),
      error: tr("Analysis failed · retry", "Ошибка анализа · повторите"),
      ready: tr("Checked", "Проверено")
    }[this.phase];
    const same = this.sameScope();
    return s && same && !["idle", "scanning"].includes(this.phase)
      ? state +
          " · " +
          s.files.size +
          " / " +
          s.eligible +
          " · " +
          tr("excluded", "исключено") +
          " " +
          s.excluded +
          " · " +
          tr("unknown", "неизвестно") +
          " " +
          s.unknown
      : state;
  }
  private sameScope() {
    return !!this.snapshot && JSON.stringify(this.snapshot.options) === JSON.stringify(this.options);
  }
  private switchTab(tab: Tab) {
    this.tab = tab;
    this.query = "";
    this.page = 0;
    this.detail = undefined;
    this.render();
  }
  private openDetail(key: string, paths?: readonly string[]) {
    this.detail = {
      key,
      paths,
      page: 0,
      scroll: this.scroll.scrollTop,
      focus: this.element.ownerDocument.activeElement?.getAttribute("data-health-action")
    };
    this.render();
    this.scroll.scrollTop = 0;
    this.element.querySelector<HTMLElement>(".veynrel-portrait-detail")?.focus();
  }
  private back() {
    const detail = this.detail!;
    this.detail = undefined;
    this.render();
    this.element
      .findAll("[data-health-action]")
      .find((el) => el.getAttribute("data-health-action") === detail.focus)
      ?.focus({ preventScroll: true });
    this.scroll.scrollTop = detail.scroll;
  }
  private render() {
    if (this.disposed) return;
    const active = this.element.ownerDocument.activeElement;
    const focus = active && this.element.contains(active) ? active.getAttribute("data-health-action") : null;
    this.epoch++;
    this.element.empty();
    const root = this.element;
    root.dataset.state = this.phase;
    const top = root.createDiv({ cls: "veynrel-portrait-top" });
    const title = top.createDiv();
    title.createEl("h1", { text: t("@polish.catalog.portrait"), attr: { tabindex: "-1", "data-health-heading": "true" } });
    title.createEl("small", { text: tr("Local analysis of words, phrases and topics", "Локальный анализ слов, фраз и тем") });
    const controls = top.createDiv({ cls: "veynrel-portrait-controls" });
    button(controls, this.options.folder || t("@workspace.all"), () => this.pickFolder(), "scope");
    button(
      controls,
      tr("Filters", "Фильтры"),
      () => {
        this.filters = !this.filters;
        this.render();
      },
      "filters"
    ).setAttribute("aria-expanded", String(this.filters));
    if (this.controller)
      button(
        controls,
        tr("Cancel", "Отменить"),
        () => {
          this.controller?.abort();
          this.controller = undefined;
          this.phase = "cancelled";
          this.render();
        },
        "cancel"
      );
    else
      button(
        controls,
        this.snapshot ? tr("Refresh", "Обновить") : tr("Analyze", "Проанализировать"),
        () => {
          void this.scan();
        },
        "scan",
        true
      );
    if (this.filters) this.renderFilters(root);
    const bar = root.createDiv({ cls: "veynrel-portrait-controls" });
    bar.createSpan({ cls: "veynrel-portrait-status", text: this.status(), attr: { role: "status" } });
    bar.createSpan({ cls: "veynrel-portrait-muted", text: tr("Local · no AI", "Без сети и AI") });
    button(bar, tr("Coverage", "Охват"), () => this.coverage(), "coverage");
    if (this.detail && this.sameScope()) {
      this.renderDetail(root, this.detail);
      return;
    }
    const nav = root.createEl("nav", { cls: "veynrel-portrait-nav", attr: { "aria-label": t("@polish.catalog.portrait") } });
    for (const tab of tabs)
      button(nav, tabName(tab), () => this.switchTab(tab), tab).setAttribute("aria-pressed", String(this.tab === tab));
    const s = this.snapshot;
    if (!s || !this.sameScope() || ["idle", "scanning", "cancelled"].includes(this.phase)) {
      const box = panel(
        root,
        this.phase === "idle" ? tr("Explore your vault", "Изучите содержание хранилища") : this.status(),
        tr("Start a local count using saved Markdown notes.", "Запустите локальный подсчёт по сохранённым Markdown-заметкам."),
        "text"
      );
      box.addClass("veynrel-portrait-empty");
    } else if (this.tab === "stats") this.statistics(root, s);
    else if (this.tab === "topics") this.topics(root, s);
    else if (!s.total) {
      const card = panel(
        root,
        this.phase === "error" ? this.status() : tr("No matching text", "Нет подходящего текста"),
        tr("Check coverage or reset the scope and filters.", "Посмотрите охват или сбросьте область и фильтры.")
      );
      button(
        card,
        tr("Reset filters", "Сбросить фильтры"),
        () => this.policy({ folder: "", tag: "", exclude: "", script: "all", quotes: false }),
        "reset"
      );
    } else if (this.tab === "summary") this.summary(root, s);
    else this.list(root, s);
    if (focus)
      root
        .findAll("[data-health-action]")
        .find((el) => el.getAttribute("data-health-action") === focus)
        ?.focus({ preventScroll: true });
  }
  private pickFolder() {
    const folders = this.scope.snapshot.folders;
    const choose = (folder: string) => {
      if (!this.disposed) this.policy({ folder });
    };
    new (class extends FuzzySuggestModal<string> {
      getItems() {
        return ["", ...folders.map((f) => f.path)];
      }
      getItemText(item: string) {
        return item || t("@workspace.all");
      }
      onChooseItem(folder: string) {
        choose(folder);
      }
    })(this.app).open();
  }
  private renderFilters(parent: HTMLElement) {
    const box = panel(parent, tr("Filters", "Фильтры"));
    const row = box.createDiv({ cls: "veynrel-portrait-controls" });
    const field = (name: string, value: string, key: "tag" | "exclude") => {
      const l = row.createEl("label", { cls: "veynrel-portrait-field", text: name });
      const input = key === "exclude" ? l.createEl("textarea") : l.createEl("input");
      input.value = value;
      input.addEventListener("change", () =>
        this.policy({
          [key]: key === "tag" ? input.value.trim().replace(/^#/u, "").toLowerCase().normalize("NFC") : input.value.trim()
        })
      );
    };
    field(tr("Exact tag", "Точный тег"), this.options.tag, "tag");
    select<Script>(
      row,
      tr("Writing system", "Письменность"),
      [
        ["all", tr("All", "Все")],
        ["cyrillic", tr("Cyrillic", "Кириллица")],
        ["latin", tr("Latin", "Латиница")],
        ["mixed", tr("Mixed", "Смешанная")],
        ["other", tr("Other", "Другая")]
      ],
      this.options.script,
      (script) => this.policy({ script })
    );
    field(tr("Exclude paths · one per line", "Исключить пути · по одному на строку"), this.options.exclude, "exclude");
    const toggle = (name: string, on: boolean, change: () => void) => {
      const l = row.createEl("label", { cls: "veynrel-portrait-check" });
      const input = l.createEl("input", { type: "checkbox" });
      input.checked = on;
      l.createSpan({ text: name });
      input.addEventListener("change", change);
    };
    toggle(tr("Include quotations", "Учитывать цитаты"), this.options.quotes, () =>
      this.policy({ quotes: !this.options.quotes })
    );
    toggle(tr("Hide stopwords in ranking", "Скрыть стоп-слова в выдаче"), this.hideStops, () => {
      this.hideStops = !this.hideStops;
      this.page = 0;
      this.render();
    });
  }
  private rows(s: PortraitSnapshot, length: number) {
    this.sorted ??= rank(s.ranks.values(), this.metric);
    return this.sorted.filter((r) => {
      const parts = r.key.split(" ");
      return (
        parts.length === length &&
        (!this.hideStops || !parts.every((w) => stopwords.has(w))) &&
        (length === 1 || (r.count >= this.minCount && r.docs >= this.minDocs))
      );
    });
  }
  private order(parent: HTMLElement) {
    for (const metric of ["count", "docs"] as const)
      button(
        parent,
        metric === "count" ? counts() : tr("By notes", "По заметкам"),
        () => {
          this.metric = metric;
          this.sorted = undefined;
          this.page = 0;
          this.render();
        },
        "sort-" + metric
      ).setAttribute("aria-pressed", String(metric === this.metric));
  }
  private metrics(parent: HTMLElement, s: PortraitSnapshot) {
    const el = parent.createDiv({ cls: "veynrel-portrait-metrics" });
    for (const [name, value, hint] of [
      [docs(), s.files.size, tr("Analyzed", "Проанализировано")],
      [tabName("words"), s.total, tr("Before stopwords", "До фильтра стоп-слов")],
      [tr("Unique forms", "Уникальные формы"), s.distinct, tr("Normalized forms", "Нормализованные формы")],
      [tr("Tag topics", "Темы по тегам"), s.tags.size, tr("Groups may overlap", "Группы могут пересекаться")]
    ] as const) {
      const card = el.createDiv({ cls: "veynrel-portrait-card" });
      card.createEl("small", { text: name });
      card.createEl("strong", { text: fmt(value) });
      card.createEl("small", { text: hint });
    }
  }
  private table(parent: HTMLElement, rows: Rank[], prefix: string) {
    const table = parent.createEl("table"),
      head = table.createTHead().insertRow();
    for (const name of [prefix === "phrases" ? tabName("phrases") : tabName("words"), counts(), docs()])
      head.createEl("th", { text: name, attr: { scope: "col" } });
    const body = table.createTBody();
    for (const [i, r] of rows.entries()) {
      const row = body.insertRow(),
        cell = row.insertCell();
      button(cell, r.key, () => this.openDetail(r.key), prefix + "-row-" + i);
      if (prefix === "top") {
        const meter = cell.createEl("progress");
        meter.max = rows[0][this.metric];
        meter.value = r[this.metric];
        meter.setAttribute("aria-hidden", "true");
      }
      row.insertCell().setText(fmt(r.count));
      row.insertCell().setText(fmt(r.docs));
    }
  }
  private summary(parent: HTMLElement, s: PortraitSnapshot) {
    this.metrics(parent, s);
    const grid = parent.createDiv({ cls: "veynrel-portrait-grid" });
    const cloud = panel(
      grid,
      tr("Word cloud", "Облако слов"),
      tr("Select a word to see its context", "Нажмите на слово для просмотра контекста"),
      "sliders-horizontal"
    );
    const controls = cloud.createDiv({ cls: "veynrel-portrait-controls" });
    this.order(controls);
    const words = this.rows(s, 1),
      shown = words.slice(0, 25);
    controls.createEl("small", { text: tr("Shown", "Показано") + " " + shown.length + " / " + fmt(words.length) });
    const field = cloud.createDiv({ cls: "veynrel-portrait-cloud" });
    // Place the highest rank in the middle of a stable, wrapping reading order.
    const order = shown.map((r, i) => ({ r, i })).sort((a, b) => (a.i % 2 ? -a.i : a.i) - (b.i % 2 ? -b.i : b.i));
    const tip = cloud.createEl("small", { cls: "veynrel-portrait-tip" });
    const hint = tr(
      "Size follows frequency. Position and color do not encode topics.",
      "Размер отражает частоту. Цвет и положение не кодируют темы."
    );
    tip.setText(hint);
    for (const { r, i } of order) {
      const b = button(field, r.key, () => this.openDetail(r.key), "cloud-" + i);
      b.style.setProperty("--portrait-size", 0.82 + 1.7 * Math.sqrt(r[this.metric] / shown[0][this.metric]) + "em");
      b.title = r.key + " · " + counts() + " " + fmt(r.count) + " · " + docs() + " " + fmt(r.docs);
      b.setAttribute("aria-label", b.title);
      for (const event of ["focus", "pointerenter"]) b.addEventListener(event, () => tip.setText(b.title));
      for (const event of ["blur", "pointerleave"]) b.addEventListener(event, () => tip.setText(hint));
    }
    const top = panel(
      grid,
      tr("Top words", "Частые слова"),
      tr("Exact occurrences and note counts", "Точное число употреблений и заметок"),
      "chart-column"
    );
    this.table(top, words.slice(0, 6), "top");
    button(top, tr("All words", "Все слова"), () => this.switchTab("words"), "all-words");
    const phrases = panel(
      grid,
      tr("Frequent phrases", "Частые фразы"),
      tr("Adjacent pairs of words", "Сочетания · 2 слова"),
      "align-left"
    );
    this.table(phrases, this.rows(s, 2).slice(0, 4), "phrases");
    button(phrases, tr("All phrases", "Все фразы и контекст"), () => this.switchTab("phrases"), "all-phrases");
    const tags = panel(
      grid,
      tr("Tag topics", "Темы по тегам"),
      tr("Notes sharing an explicit tag", "Заметки с общим тегом"),
      "tag"
    );
    this.groupRows(tags, this.tagGroups(s).slice(0, 4));
    button(tags, tr("Explore topics", "Исследовать темы"), () => this.switchTab("topics"), "all-topics");
  }
  private list(parent: HTMLElement, s: PortraitSnapshot) {
    const phrases = this.tab === "phrases";
    const box = panel(parent, phrases ? tr("Frequent phrases", "Частые фразы") : tr("Word list", "Список слов"));
    const controls = box.createDiv({ cls: "veynrel-portrait-controls" });
    const query = controls.createEl("input", {
      type: "search",
      placeholder: tr("Find in results", "Найти в результатах"),
      attr: { "aria-label": tr("Search", "Поиск") }
    });
    query.value = this.query;
    this.order(controls);
    if (phrases) {
      select(
        controls,
        tr("Length", "Длина"),
        [
          ["2", tr("2 words", "2 слова")],
          ["3", tr("3 words", "3 слова")]
        ],
        String(this.length),
        (v) => {
          this.length = Number(v);
          this.page = 0;
          this.render();
        }
      );
      for (const [name, key, min] of [
        [tr("Min. occurrences", "Мин. употреблений"), "minCount", 2],
        [tr("Min. notes", "Мин. заметок"), "minDocs", 1]
      ] as const) {
        const input = controls
          .createEl("label", { cls: "veynrel-portrait-field", text: name })
          .createEl("input", { type: "number", attr: { min: String(min) } });
        input.value = String(this[key]);
        input.addEventListener("change", () => {
          this[key] = Math.max(min, Math.floor(Number(input.value)) || min);
          this.page = 0;
          this.render();
        });
      }
    }
    const result = box.createDiv(),
      rows = this.rows(s, phrases ? this.length : 1);
    const draw = () => {
      result.empty();
      const needle = this.query.toLowerCase().normalize("NFC");
      const matches = needle ? rows.filter((r) => r.key.includes(needle)) : rows;
      this.table(result, matches.slice(this.page * pageSize, (this.page + 1) * pageSize), phrases ? "phrases" : "words");
      pager(result, matches.length, this.page, pageSize, (p) => {
        this.page = p;
        draw();
      });
    };
    query.addEventListener("input", () => {
      this.query = query.value;
      this.page = 0;
      draw();
    });
    draw();
  }
  private tagGroups(s: PortraitSnapshot): [string, string[]][] {
    return Array.from(s.tags, ([tag, paths]) => ["#" + tag, paths] as [string, string[]]).sort(
      (a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)
    );
  }
  private groupRows(el: HTMLElement, groups: [string, readonly string[]][]) {
    const list = el.createDiv(),
      group = el.dataset.group ?? "preview";
    const draw = (page: number) => {
      this.groupPages.set(group, page);
      list.empty();
      for (const [i, [name, paths]] of groups.slice(page * pageSize, (page + 1) * pageSize).entries()) {
        const row = list.createDiv({ cls: "veynrel-portrait-group" });
        button(row, name, () => this.openDetail(name, paths), "group-" + i + "-" + el.dataset.group);
        row.createSpan({ text: fmt(paths.length) });
      }
      if (groups.length > pageSize) pager(list, groups.length, page, pageSize, draw);
    };
    draw(Math.min(this.groupPages.get(group) ?? 0, Math.max(0, Math.ceil(groups.length / pageSize) - 1)));
  }
  private topics(parent: HTMLElement, s: PortraitSnapshot) {
    const grid = parent.createDiv({ cls: "veynrel-portrait-grid" });
    const tags = panel(
      grid,
      tr("Tag topics", "Темы по тегам"),
      tr("Explicit tags · groups may overlap", "Явные теги · группы могут пересекаться"),
      "tag"
    );
    tags.dataset.group = "tags";
    this.groupRows(tags, this.tagGroups(s));
    const families = panel(
      grid,
      tr("Semantic families", "Смысловые семейства"),
      tr("Existing semantic snapshot · members in this scope", "Существующий смысловой снимок · участники в этой области"),
      "network"
    );
    families.dataset.group = "families";
    const snap = this.families()?.getSnapshot(),
      projection = semanticFamilies(snap);
    if (projection && this.phase !== "stale") {
      const groups = projection.families
        .map((family, i): [string, string[]] => [
          t("@routes.family", { n: i + 1 }),
          family.paths.filter((path) => s.files.has(path))
        ])
        .filter(([, paths]) => paths.length);
      this.groupRows(families, groups);
      families.createEl("small", {
        text:
          tr("Mapped", "На карте") +
          " " +
          projection.map.nodes.filter((node) => s.files.has(node.path)).length +
          " / " +
          s.files.size +
          " · " +
          tr("Families", "Семейства") +
          " " +
          groups.length
      });
    } else {
      families.createEl("p", {
        text:
          tr("No current family snapshot", "Нет актуального снимка семейств") +
          " · " +
          (snap?.reason ?? snap?.state ?? tr("not computed", "не рассчитан"))
      });
      button(families, tr("Open semantics", "Открыть семантику"), this.semantics, "semantics");
    }
    const untagged = panel(parent, tr("Notes without tags", "Заметки без тегов"));
    untagged.createEl("strong", { text: fmt(Array.from(s.files.values()).filter((e) => !e.file.tags.length).length) });
  }
  private statistics(parent: HTMLElement, s: PortraitSnapshot) {
    this.metrics(parent, s);
    const grid = parent.createDiv({ cls: "veynrel-portrait-grid" });
    const folders = panel(
      grid,
      tr("Volume by folder", "Объём по папкам"),
      tr("Immediate containing folder", "Непосредственная папка заметки"),
      "folder"
    );
    const list = folders.createDiv(),
      entries = Array.from(s.folders).sort((a, b) => b[1].words - a[1].words || (a[0] < b[0] ? -1 : 1));
    const draw = (p: number) => {
      list.empty();
      const table = list.createEl("table"),
        header = table.insertRow();
      for (const title of [tr("Folder", "Папка"), docs(), tabName("words")]) header.createEl("th", { text: title });
      for (const [name, v] of entries.slice(p * pageSize, (p + 1) * pageSize)) {
        const row = table.insertRow();
        for (const value of [name || "/", fmt(v.notes), fmt(v.words)]) row.insertCell().setText(value);
      }
      if (entries.length > pageSize) pager(list, entries.length, p, pageSize, draw);
    };
    draw(0);
    const ttr = panel(grid, tr("Lexical diversity", "Словарное разнообразие"));
    ttr.createEl("strong", {
      text: s.total
        ? (s.distinct / s.total).toLocaleString(currentLanguage(), { style: "percent", maximumFractionDigits: 1 })
        : "—"
    });
    ttr.createEl("p", {
      text: tr(
        "TTR = normalized forms / words. It depends on corpus size and composition.",
        "TTR = уникальные формы / слова. Доля зависит от размера и состава корпуса."
      )
    });
    button(
      panel(parent, tr("Method and coverage", "Метод и охват")),
      tr("Show method and files", "Показать метод и файлы"),
      () => this.coverage(),
      "method"
    );
  }
  private renderDetail(parent: HTMLElement, detail: Detail) {
    button(parent, "← " + tr("Results", "К результатам"), () => this.back(), "back");
    parent.createEl("h2", { cls: "veynrel-portrait-detail", text: detail.key, attr: { tabindex: "-1" } });
    const s = this.snapshot!,
      version = this.epoch,
      active = () => !this.disposed && this.epoch === version;
    if (!detail.paths) {
      const row = s.ranks.get(detail.key)!;
      const metrics = parent.createDiv({ cls: "veynrel-portrait-metrics veynrel-portrait-detail-counts" });
      for (const [label, value] of [[counts(), row.count], [docs(), row.docs]] as const) {
        const metric = metrics.createDiv({ cls: "veynrel-portrait-card" });
        metric.createEl("small", { text: label });
        metric.createEl("strong", { text: fmt(value) });
      }
    }
    const card = panel(parent, detail.paths ? tr("Members", "Участники") : tr("Contexts", "Контекст употребления"));
    const go = (p: number) => {
      detail.page = p;
      this.render();
    };
    if (detail.paths) {
      for (const path of detail.paths.slice(detail.page * pageSize, (detail.page + 1) * pageSize)) {
        const entry = s.files.get(path);
        button(
          card,
          path,
          () => {
            if (entry && this.source.current(entry.file)) void openHealthNote(this.app, path);
          },
          "member"
        );
      }
      pager(card, detail.paths.length, detail.page, pageSize, go);
      return;
    }
    const reads = new Map<RecordEntry, Promise<string | undefined>>(),
      size = 8;
    for (const [i, hit] of occurrences(s, detail.key, detail.page * size, size).entries()) {
      const item = card.createEl("article", { cls: "veynrel-portrait-context" });
      item.createEl("strong", { text: hit.entry.file.path + " · " + tr("line", "строка") + " " + (hit.line + 1) });
      const example = item.createEl("p");
      let read = reads.get(hit.entry);
      if (!read) {
        read = confirmedText(this.source, hit.entry);
        reads.set(hit.entry, read);
      }
      const stale = () =>
        example.setText(
          tr("Source changed or unavailable. Refresh the portrait.", "Источник изменён или недоступен. Обновите портрет.")
        );
      void read.then((text) => {
        if (!active()) return;
        if (text === undefined || !this.source.current(hit.entry.file)) {
          stale();
          return;
        }
        example.appendText(
          text
            .slice(Math.max(0, hit.start - 90), hit.start)
            .split(/[\r\n]/u)
            .pop() ?? ""
        );
        example.createEl("mark", { text: text.slice(hit.start, hit.end) });
        example.appendText(text.slice(hit.end, hit.end + 90).split(/[\r\n]/u)[0]);
        button(
          item,
          tr("Open", "Открыть"),
          () => {
            void this.source.open(hit, active).then((ok) => {
              if (active() && !ok) stale();
            }, stale);
          },
          "open-" + i
        );
      });
    }
    pager(card, row.count, detail.page, size, go);
  }
  private coverage() {
    const modal = new Modal(this.app);
    this.dialog = modal;
    modal.setTitle(tr("Analysis coverage", "Охват анализа"));
    const el = modal.contentEl;
    el.createEl("p", { text: this.status() });
    el.createEl("p", {
      text: tr(
        "Saved text, NFC lowercase, no stemming. Code, markup, embeds, service files and Recall sections are excluded. Translations and imported text carry no authorship attribution.",
        "Сохранённый текст, NFC и нижний регистр без лемматизации. Код, разметка, вложения, служебные файлы и секции Recall исключаются. Переводам и импортированному тексту авторство не присваивается."
      )
    });
    el.createEl("p", {
      text:
        tr(
          "Limits · bytes/file, characters/line, characters/token, words/file, words/snapshot, distinct terms including phrases",
          "Лимиты · байт/файл, знаков/строка, знаков/токен, слов/файл, слов/снимок, форм включая фразы"
        ) +
        " · " +
        Object.values(limits).map(fmt).join(" / ")
    });
    const stops = el.createEl("details");
    stops.createEl("summary", { text: tr("Stopwords v1", "Стоп-слова v1") });
    stops.createEl("p", { text: Array.from(stopwords).join(", ") });
    if (this.snapshot && this.sameScope()) {
      const issues = Array.from(this.snapshot.issues),
        list = el.createDiv();
      const draw = (page: number) => {
        list.empty();
        for (const [path, reason] of issues.slice(page * pageSize, (page + 1) * pageSize))
          list.createEl("p", { text: path + " · " + label(reason) });
        if (issues.length > pageSize) pager(list, issues.length, page, pageSize, draw);
      };
      draw(0);
    }
    button(el, tr("Close", "Закрыть"), () => modal.close(), "close");
    modal.open();
  }
}
