import { setIcon, type App } from "obsidian";
import { orgText as l } from "./organizationView";
import {
  OrganizationRegistry,
  type RegistryReview,
} from "./organizationRegistry";
import {
  organizationDocument,
  parseOrganizationDocument,
  requireOrganizationDefinitions,
  type OrganizationDefinitions,
} from "./organizationProfile";
import { ObsidianRegistry } from "./obsidianRegistry";
import { RegistryApplyModal } from "./registryApplyModal";
import type { SafeApplyService } from "./safeApply";
import {
  emptyRouting,
  routingPath,
  validateRouting,
  type RouteRule,
  type Routing,
  type RouteInput,
} from "./routing";
import {
  discoverOrganization,
  proposedRouting,
  validateDestinations,
  type Observation,
} from "./routingVault";
import { readSavedNote, sameSavedNote, type SavedNote } from "./savedNote";
import { promptPath } from "../utils/knowledgeScope";

type Page = "overview" | "routes" | "tags" | "test";
type Discovery = Awaited<ReturnType<typeof discoverOrganization>>;
const tabs: Record<Page, () => string> = {
  overview: () => l("Overview", "Сводка"),
  routes: () => l("Routes", "Маршруты"),
  tags: () => l("Tags and properties", "Теги и свойства"),
  test: () => l("Test rule", "Проверить правило"),
};
function button(
  el: HTMLElement,
  text: string,
  action: () => void,
  key: string,
  primary = false,
  icon?: string,
) {
  const b = el.createEl("button", {
    cls: primary ? "mod-cta" : "",
    attr: { type: "button", "data-or-action": key },
  });
  if (icon) setIcon(b.createSpan(), icon);
  b.createSpan({ text });
  b.onclick = action;
  return b;
}
function field(
  el: HTMLElement,
  name: string,
  value: string,
  key: string,
  options?: [string, string][],
) {
  const label = el.createEl("label", { cls: "or-field" });
  label.createSpan({ text: name });
  const input = options
    ? label.createEl("select")
    : label.createEl("input", { type: "text" });
  for (const [id, title] of options ?? [])
    input.createEl("option", { value: id, text: title });
  input.dataset.orField = key;
  input.value = value;
  return input;
}
function panel(el: HTMLElement, title: string) {
  const box = el.createEl("section", { cls: "or-panel" });
  box.createEl("h3", { text: title });
  return box;
}
function errorLabel(error: unknown) {
  const key = error instanceof Error ? error.message : "invalid";
  const labels: Record<string, string> = {
    invalid: l("Invalid rules or fields", "Некорректный формат или поля"),
    unsupported: l(
      "Unsupported registry version",
      "Версия реестра не поддерживается",
    ),
    missing: l("Document not found", "Документ не найден"),
    changed: l(
      "The source changed. Review it again.",
      "Источник изменился. Повторите проверку.",
    ),
    stale: l("Review is out of date", "Проверка устарела"),
    conflict: l(
      "The path is occupied or the source changed",
      "Путь занят или источник изменился",
    ),
    limit: l("Size or entry limit exceeded", "Превышено ограничение объёма"),
    save: l(
      "Save failed; check the selected document",
      "Не удалось сохранить. Проверьте выбранный документ",
    ),
    editor: l(
      "Save and close the editor before editing rules",
      "Сохраните и закройте редактор перед изменением правил",
    ),
    unchanged: l("No changes to review", "Изменений нет"),
    "template-config": l(
      "Check the templates configuration",
      "Проверьте настройки шаблонов",
    ),
    destination: l(
      "Check the selected folders, template and allowed tags",
      "Проверьте выбранные папки, шаблон и разрешённые теги",
    ),
  };
  return labels[key] ?? labels.invalid;
}
function routeReason(reason: string): string {
  const labels: Record<string, [string, string]> = {
    "unsafe-title": [
      "Enter a safe file name without a path",
      "Укажите безопасное имя без пути",
    ],
    "unknown-type": ["Select a defined type", "Выберите определённый тип"],
    "unknown-choice": [
      "Selected rule is unavailable",
      "Выбранное правило недоступно",
    ],
    "inbox-unavailable": [
      "Inbox folder is unavailable",
      "Папка Входящие недоступна",
    ],
    "no-match": [
      "No enabled rule matches this type and project",
      "Для типа и проекта нет подходящего включённого правила",
    ],
    "different-effects": [
      "Matching rules propose different results",
      "Подходящие правила предлагают разные результаты",
    ],
    "folder-unavailable": [
      "Folder is missing, ambiguous or excluded",
      "Папка отсутствует, неоднозначна или исключена",
    ],
    "template-unavailable": [
      "Template is missing, ambiguous or excluded",
      "Шаблон отсутствует, неоднозначен или исключён",
    ],
    "tag-not-allowed": [
      "A rule tag is unavailable for new materials",
      "Тег правила недоступен для новых материалов",
    ],
    collision: [
      "The proposed path is occupied or unsafe",
      "Предлагаемый путь занят или небезопасен",
    ],
    "property-conflict": [
      "Existing property has a different value",
      "У свойства уже есть другое значение",
    ],
    explicit: ["Selected rule", "Выбранное правило"],
    "type-project": ["Exact type and project", "Совпадение типа и проекта"],
    type: ["Exact type", "Совпадение типа"],
    legacy: [
      "This v1 registry has no routes",
      "У этого реестра v1 нет маршрутов",
    ],
    authority: ["Check the active source", "Проверьте активный источник"],
    "source-changed": [
      "Review the current source",
      "Проверьте текущий источник",
    ],
    revision: [
      "Recalculate for this revision",
      "Повторите расчёт для этой ревизии",
    ],
  };
  const pair = labels[reason];
  return pair ? l(...pair) : reason;
}
export class VaultRulesView {
  readonly element: HTMLElement;
  private body!: HTMLElement;
  private summaryVisible = false;
  private page: Page = "overview";
  private version = 0;
  private editGeneration = 0;
  private readonly lifetime = new AbortController();
  private scan?: AbortController;
  private discovery?: Discovery;
  private inventoryEpoch = 0;
  private observedAt = 0;
  private draftIncludesObservations = false;
  private selectedSource?: SavedNote;
  private quote = "";
  private draft?: OrganizationDefinitions;
  private destination = "";
  private input: RouteInput = { typeId: "", title: "" };
  private readonly cleanup: (() => void)[] = [];
  private invalidate?: () => void;
  private invalidatePath?: (path: string) => void;
  constructor(
    private app: App,
    parent: HTMLElement,
    private registry: OrganizationRegistry,
    private native: ObsidianRegistry,
    private service: SafeApplyService,
    private taxonomy: () => void,
    private history: () => void,
  ) {
    this.element = parent.createDiv({ cls: "veynrel-vault-rules" });
    this.cleanup.push(
      registry.subscribe(() => {
        if (this.summaryVisible && this.page !== "test") this.show();
        else this.invalidate?.();
      }),
    );
    const changed = (file: { path: string }, old?: string) => {
      this.inventoryEpoch++;
      this.invalidatePath?.(file.path);
      if (old) this.invalidatePath?.(old);
      this.scan?.abort();
    };
    const vault = app.vault;
    const refs = [
      vault.on("modify", changed),
      vault.on("create", changed),
      vault.on("delete", changed),
      vault.on("rename", changed),
    ];
    this.cleanup.push(() => refs.forEach((ref) => vault.offref(ref)));
    const editor = app.workspace.on("editor-change", (_editor, info) => {
      if (info.file) changed(info.file);
    });
    this.cleanup.push(() => app.workspace.offref(editor));
    void this.open();
  }
  dispose() {
    this.lifetime.abort();
    this.scan?.abort();
    this.version++;
    for (const remove of this.cleanup) remove();
    this.element.remove();
  }
  private async open() {
    this.show();
    if (this.registry.path && !this.registry.definitions) {
      const v = this.version;
      try {
        await this.registry.load(this.lifetime.signal);
      } catch {
        /* The source state is shown in overview. */
      }
      if (this.live(v)) this.show();
    }
  }
  private live(v: number) {
    return !this.lifetime.signal.aborted && this.version === v;
  }
  private guarded(fn: () => Promise<void>) {
    const v = this.version;
    void fn().catch((e) => {
      if (this.live(v)) this.error(e);
    });
  }
  private error(e: unknown) {
    this.body.querySelector(".or-error")?.remove();
    const p = this.body.createEl("p", {
      cls: "or-error",
      text: errorLabel(e),
      attr: { role: "alert", tabindex: "-1" },
    });
    p.focus();
  }
  private frame(name?: string) {
    this.summaryVisible = false;
    const focus = this.element.contains(
      this.element.ownerDocument.activeElement,
    );
    this.version++;
    this.scan?.abort();
    this.scan = undefined;
    this.invalidate = undefined;
    this.invalidatePath = undefined;
    this.element.empty();
    const top = this.element.createDiv({ cls: "or-bar" });
    const heading = top.createEl("h2", {
      text: l("Vault rules", "Правила хранилища"),
      attr: { tabindex: "-1" },
    });
    if (focus) heading.focus({ preventScroll: true });
    button(
      top,
      l("Source", "Источник"),
      () => this.source(),
      "source",
      false,
      "file-text",
    );
    const nav = this.element.createEl("nav", {
      cls: "or-tabs",
      attr: { "aria-label": heading.textContent ?? "" },
    });
    for (const [id, label] of Object.entries(tabs)) {
      const b = button(
        nav,
        label(),
        () => {
          this.page = id as Page;
          this.show();
        },
        id,
      );
      if (id === this.page) b.setAttribute("aria-current", "page");
    }
    this.body = this.element.createDiv({ cls: "or-body" });
    if (name) this.body.createEl("h3", { text: name });
    return this.body;
  }
  private show() {
    this.frame();
    this.summaryVisible = true;
    const defs = this.registry.definitions;
    if (this.registry.invalidPreferences || (this.registry.path && !defs)) {
      const box = panel(this.body, l("Rules source", "Источник правил"));
      box.createEl("p", {
        text:
          this.registry.path ?? l("Invalid settings", "Некорректные настройки"),
      });
      box.createEl("p", {
        text:
          this.registry.state === "unloaded"
            ? l("Loading document…", "Чтение документа…")
            : errorLabel(Error(this.registry.state)),
      });
      button(
        box,
        l("Check again", "Проверить снова"),
        () => void this.open(),
        "reload",
      );
      button(
        box,
        l("Select document", "Выбрать документ"),
        () => this.source(),
        "select",
      );
      return;
    }
    if (!defs) {
      const box = panel(
        this.body,
        l("Connect your vault rules", "Подключите правила хранилища"),
      );
      box.addClass("or-empty");
      box.createEl("p", {
        text: l(
          "Choose a Markdown document or review suggestions from your vault.",
          "Выберите Markdown или подготовьте предложения по структуре хранилища.",
        ),
      });
      button(
        box,
        l("Find existing rules", "Найти существующие правила"),
        () => this.startScan(),
        "discover",
        true,
        "search",
      );
      button(
        box,
        l("Choose file", "Выбрать файл"),
        () => this.source(),
        "select",
      );
      const grid = this.body.createDiv({ cls: "or-grid" });
      const draft = panel(
        grid,
        l("Start from your vault", "Начать со структуры хранилища"),
      );
      button(
        draft,
        l("Start a draft", "Создать черновик"),
        () => {
          this.selectedSource = undefined;
          this.quote = "";
          this.proposals();
        },
        "starter",
      );
      button(
        panel(grid, l("Tags and conventions", "Теги и соглашения")),
        l("Tag taxonomy", "Таксономия тегов"),
        this.taxonomy,
        "taxonomy",
      );
      return;
    }
    if (this.page === "routes") {
      this.routes(defs);
      return;
    }
    if (this.page === "test") {
      this.test(defs);
      return;
    }
    if (this.page === "tags") {
      const grid = this.body.createDiv({ cls: "or-grid" });
      const tags = panel(grid, tabs.tags()),
        props = panel(grid, l("Conventions", "Соглашения"));
      for (const t of defs.tags)
        tags.createDiv({
          text: t.tag + " · " + t.state + " · " + t.description,
        });
      for (const c of defs.conventions)
        props.createDiv({ text: c.value + " · " + c.description });
      button(
        tags,
        l("Open taxonomy", "Открыть таксономию"),
        this.taxonomy,
        "taxonomy",
      );
      return;
    }
    const source = panel(
      this.body,
      l("Active rules document", "Активный документ правил"),
    );
    source.createEl("code", { text: this.registry.path! });
    source.createEl("small", {
      text: "v" + defs.version + " · " + this.registry.sourceRevision,
    });
    const metrics = this.body.createDiv({ cls: "or-metrics" });
    for (const [title, value] of [
      [tabs.routes(), String(defs.routing?.rules.length ?? 0)],
      [l("Inbox", "Входящие"), defs.routing?.inbox ?? "—"],
      [l("Defined tags", "Определения тегов"), String(defs.tags.length)],
    ]) {
      const p = panel(metrics, title);
      p.createEl("strong", { text: value });
    }
    if (!defs.routing) {
      const p = panel(
        this.body,
        l("Legacy registry v1", "Действующий реестр v1"),
      );
      p.createEl("p", {
        text: l(
          "Your tags and conventions are active. Review an extension to add routes.",
          "Теги и соглашения действуют. Для маршрутов можно расширить этот документ.",
        ),
      });
      button(
        p,
        l("Review extension", "Проверить расширение"),
        () => this.reviewRouting(emptyRouting()),
        "migrate",
        true,
      );
      return;
    }
    const grid = this.body.createDiv({ cls: "or-grid" });
    const rows = panel(grid, tabs.routes());
    for (const r of defs.routing.rules.slice(0, 5))
      rows.createDiv({ text: this.summary(r, defs.routing) });
    button(
      rows,
      l("All routes", "Все маршруты"),
      () => {
        this.page = "routes";
        this.show();
      },
      "all-routes",
    );
    button(
      panel(grid, tabs.test()),
      l("Test a route", "Проверить маршрут"),
      () => {
        this.page = "test";
        this.show();
      },
      "dry-run",
      true,
      "play",
    );
  }
  private summary(r: RouteRule, data: Routing) {
    return (
      (data.types.find((t) => t.id === r.match.typeId)?.label ??
        r.match.typeId) +
      (r.match.projectId ? " · " + r.match.projectId : "") +
      " → " +
      r.destination.folder
    );
  }
  private source() {
    const b = this.frame(l("Rules document", "Документ с правилами")),
      p = field(
        b,
        l("Markdown path", "Путь Markdown"),
        this.registry.path ?? "",
        "source-path",
      );
    button(
      b,
      l("Inspect document", "Проверить документ"),
      () => this.inspect(p.value),
      "inspect",
      true,
    );
    button(
      b,
      l("Find candidates", "Найти кандидатов"),
      () => this.startScan(),
      "discover",
    );
    if (this.registry.path)
      button(
        b,
        l("Disconnect…", "Отключить…"),
        () =>
          this.guarded(async () => {
            const v = this.version,
              r = await this.registry.prepare(
                "disconnect",
                this.registry.path!,
              );
            if (this.live(v)) this.binding(r);
          }),
        "disconnect",
      );
  }
  private inspect(path: string) {
    this.guarded(async () => {
      const v = this.version;
      if (
        !routingPath(path) ||
        promptPath(this.app.vault, path) ||
        !path.endsWith(".md") ||
        path === this.app.vault.configDir ||
        path.startsWith(this.app.vault.configDir + "/")
      )
        throw Error("invalid");
      const file = this.app.vault.getFileByPath(path);
      if (!file) throw Error("missing");
      if (file.stat.size > 262144) throw Error("limit");
      const note = await readSavedNote(this.app, path, "registry");
      if (note.state !== "ready") throw Error(note.state);
      if (!this.live(v)) return;
      if (
        /^```veynrel-organization\b/m.test(note.content) ||
        this.app.metadataCache.getFileCache(file)?.frontmatter?.[
          "veynrel-service"
        ] === "organization-registry"
      ) {
        const r = await this.registry.prepare("connect", path);
        if (this.live(v)) this.binding(r);
        return;
      }
      this.selectedSource = note;
      this.quote = "";
      const b = this.frame(
          l("Map selected text", "Сопоставить выбранный текст"),
        ),
        grid = b.createDiv({ cls: "or-grid" }),
        doc = panel(grid, l("Selected document", "Выбранный документ")),
        mapping = panel(
          grid,
          l("Map to a draft", "Сопоставление с черновиком"),
        );
      doc.createEl("code", { text: path });
      mapping.createEl("p", {
        text: l(
          "Select an excerpt, then map its meaning into rule fields.",
          "Выберите цитату и вручную сопоставьте её с полями правила.",
        ),
      });
      const pre = doc.createEl("pre", {
        cls: "or-preview",
        text: note.content,
      });
      const quote = field(
        mapping,
        l("Exact excerpt from this document", "Точная цитата из документа"),
        "",
        "quote",
      );
      button(
        mapping,
        l("Use selected excerpt", "Вставить выделенную цитату"),
        () => {
          const selection = pre.ownerDocument.getSelection();
          if (selection?.anchorNode && pre.contains(selection.anchorNode))
            quote.value = selection.toString();
        },
        "use-selection",
      );
      button(
        mapping,
        l("Prepare a draft", "Подготовить черновик"),
        () => {
          if (!quote.value.trim() || !note.content.includes(quote.value)) {
            this.error(Error("invalid"));
            return;
          }
          this.quote = quote.value;
          this.proposals();
        },
        "map",
        true,
      );
    });
  }
  private binding(r: RegistryReview) {
    const b = this.frame(
      l("Review source change", "Проверить изменение источника"),
    );
    b.createEl("code", { text: r.path });
    if (r.content) b.createEl("pre", { text: r.content, cls: "or-preview" });
    const label = b.createEl("label");
    const yes = label.createEl("input", { type: "checkbox" });
    label.createSpan({
      text:
        r.kind === "create"
          ? l(
              "Create this Markdown and connect it",
              "Создать этот Markdown и подключить",
            )
          : r.kind === "connect"
            ? l("Use this exact document", "Подключить этот документ")
            : l("Disconnect this document", "Отключить этот документ"),
    });
    const go = button(
      b,
      l("Confirm", "Подтвердить"),
      () =>
        this.guarded(async () => {
          if (!yes.checked || go.disabled) return;
          go.disabled = true;
          const v = this.version;
          try {
            if (
              r.kind === "create" &&
              this.draftIncludesObservations &&
              this.observedAt !== this.inventoryEpoch
            )
              throw Error("changed");
            if (r.kind === "create")
              this.checkDraft(parseOrganizationDocument(r.content));
            if (r.kind === "create" && this.selectedSource) {
              const n = await readSavedNote(
                this.app,
                this.selectedSource.path,
                "registry",
              );
              if (n.state !== "ready" || !sameSavedNote(n, this.selectedSource))
                throw Error("changed");
            }
            if (!this.live(v)) return;
            await this.registry.confirm(r, this.lifetime.signal);
            if (r.kind === "create" && this.live(v)) {
              const connect = await this.registry.prepare("connect", r.path);
              if (connect.content !== r.content) throw Error("changed");
              if (this.live(v))
                await this.registry.confirm(connect, this.lifetime.signal);
            }
            if (this.live(v)) {
              this.draftIncludesObservations = false;
              this.draft = undefined;
              this.selectedSource = undefined;
              this.quote = "";
              this.page = "overview";
              this.show();
            }
          } catch (e) {
            if (this.live(v)) {
              if (r.kind === "create" && this.app.vault.getFileByPath(r.path))
                button(
                  b,
                  l("Inspect existing file", "Проверить созданный файл"),
                  () => this.inspect(r.path),
                  "inspect-created",
                );
              else go.disabled = false;
            }
            throw e;
          }
        }),
      "confirm",
      true,
    );
    go.disabled = true;
    yes.onchange = () => (go.disabled = !yes.checked);
    button(
      b,
      l("Back", "Назад"),
      () => (r.kind === "create" ? this.draftView() : this.source()),
      "back",
    );
  }
  private startScan() {
    const b = this.frame(l("Local discovery", "Локальный поиск")),
      v = this.version;
    const ctrl = new AbortController();
    this.scan = ctrl;
    const progress = b.createEl("p", { attr: { role: "status" } });
    button(b, l("Cancel", "Отменить"), () => ctrl.abort(), "cancel");
    void discoverOrganization(this.app, ctrl.signal, (done, total) =>
      progress.setText(done + " / " + total),
    ).then(
      (result) => {
        if (this.live(v) && !ctrl.signal.aborted) {
          this.discovery = result;
          this.observedAt = this.inventoryEpoch;
          this.discovered();
        }
      },
      (e) => {
        if (this.live(v)) {
          if (ctrl.signal.aborted) {
            progress.setText(
              l(
                "Search stopped. Run it again for a fresh inventory.",
                "Поиск остановлен. Для нового снимка запустите его снова.",
              ),
            );
          } else this.error(e);
        }
      },
    );
  }
  private discovered() {
    const d = this.discovery!,
      b = this.frame(l("Sources and observations", "Источники и наблюдения"));
    b.createEl("p", {
      text:
        l("Checked", "Проверено") +
        " " +
        d.checked +
        " / " +
        d.total +
        " · " +
        l("Excluded", "Исключено") +
        " " +
        d.excluded +
        " · " +
        l("Missing metadata", "Без метаданных") +
        " " +
        d.unknown +
        (d.truncated ? " · " + l("Partial", "Частично") : "") +
        " · " +
        l("Cache freshness unverified", "Свежесть метаданных не подтверждена"),
    });
    const grid = b.createDiv({ cls: "or-grid" });
    const list = panel(grid, l("Candidate documents", "Возможные документы"));
    if (!d.candidates.length)
      list.createEl("p", {
        text: l(
          "No candidates in the checked scope",
          "В проверенной области кандидатов нет",
        ),
      });
    for (const c of d.candidates)
      button(
        list,
        c.path +
          " · " +
          (c.reason === "marker"
            ? l("service marker", "служебный маркер")
            : l("name match", "похожее имя")),
        () => this.inspect(c.path),
        "candidate",
      );
    const p = panel(grid, l("Observed organization", "Наблюдаемая структура"));
    for (const fact of [
      ...d.snapshot.types,
      ...d.snapshot.folders,
      ...d.snapshot.properties,
    ].slice(0, 12))
      p.createDiv({
        text: fact.value + " · " + fact.notes + " · " + fact.examples[0],
      });
    for (const [tag, examples] of Object.entries(d.snapshot.tagExamples).slice(
      0,
      4,
    ))
      p.createDiv({ text: "#" + tag + " · " + examples[0] });
    if (d.templates)
      p.createDiv({ text: l("Templates", "Шаблоны") + " · " + d.templates });
    button(
      p,
      l("Prepare suggestions", "Подготовить предложения"),
      () => this.proposals(),
      "proposals",
      true,
    );
    button(
      b,
      l("Choose another file", "Выбрать другой файл"),
      () => this.source(),
      "select",
    );
  }
  private proposals() {
    const b = this.frame(l("Draft suggestions", "Предложения для черновика")),
      groups = this.discovery?.groups ?? [];
    if (this.quote)
      b.createEl("blockquote", {
        text: this.selectedSource?.path + "\n" + this.quote,
      });
    const selected = new Set<Observation>();
    for (const g of groups) {
      const label = b.createEl("label", { cls: "or-panel" }),
        check = label.createEl("input", { type: "checkbox" });
      label.createSpan({ text: g.type + " → " + g.folder + " · " + g.count });
      label.createEl("small", { text: g.examples.join(" · ") });
      check.onchange = () => {
        if (check.checked) selected.add(g);
        else selected.delete(g);
      };
    }
    if (!groups.length)
      b.createEl("p", {
        text: l(
          "Optional blank starter. Add your own types and destinations.",
          "Необязательный пустой шаблон. Добавьте свои типы и папки.",
        ),
      });
    button(
      b,
      l("Edit draft", "Редактировать черновик"),
      () => {
        if (selected.size && this.observedAt !== this.inventoryEpoch) {
          this.error(Error("changed"));
          return;
        }
        this.draftIncludesObservations = selected.size > 0;
        const routing = proposedRouting([...selected]);
        this.draft = {
          version: 2,
          profile: this.registry.profile ?? { version: 1, categories: [] },
          tags: [...new Set(routing.rules.flatMap((r) => r.tags))].map(
            (tag) => ({ tag, state: "allowed", description: "" }),
          ),
          conventions: [],
          routing,
        };
        this.draftView();
      },
      "draft",
      true,
    );
  }
  private draftView() {
    if (!this.draft) {
      this.proposals();
      return;
    }
    this.page = "routes";
    this.frame(l("Draft document", "Черновик документа"));
    if (this.quote)
      this.body.createEl("blockquote", {
        text: this.selectedSource?.path + "\n" + this.quote,
      });
    const path = field(
      this.body,
      l(
        "New Markdown path in an existing folder",
        "Путь нового Markdown в существующей папке",
      ),
      this.destination,
      "new-path",
    );
    path.oninput = () => (this.destination = path.value);
    this.routeList(this.draft);
    button(
      this.body,
      l("Review creation", "Проверить создание"),
      () =>
        this.guarded(async () => {
          const v = this.version;
          this.checkDraft(this.draft!);
          const r = await this.registry.prepare(
            "create",
            path.value,
            organizationDocument(null, this.draft),
          );
          if (this.live(v)) this.binding(r);
        }),
      "review-create",
      true,
    );
  }
  private routes(defs: OrganizationDefinitions) {
    if (!defs.routing) {
      button(
        this.body,
        l("Review extension to v2", "Проверить расширение до v2"),
        () => this.reviewRouting(emptyRouting()),
        "migrate",
        true,
      );
      return;
    }
    this.routeList(defs);
  }
  private routeList(defs: OrganizationDefinitions) {
    const data = defs.routing!,
      b = this.body,
      draft = defs === this.draft;
    const top = b.createDiv({ cls: "or-bar" });
    button(
      top,
      l("Add rule", "Добавить правило"),
      () => this.editor(defs),
      "add",
      true,
      "plus",
    );
    button(
      top,
      l("Types and Inbox", "Типы и Входящие"),
      () => this.types(defs),
      "types",
    );
    if (!draft)
      button(
        top,
        l("Operation history", "История операций"),
        this.history,
        "history",
      );
    const search = field(b, l("Search routes", "Найти маршрут"), "", "search"),
      list = b.createDiv();
    const draw = () => {
      list.empty();
      for (const r of data.rules.filter((r) =>
        (r.id + " " + this.summary(r, data))
          .toLowerCase()
          .includes(search.value.toLowerCase()),
      )) {
        const row = list.createDiv({ cls: "or-row" });
        row.createSpan({
          text:
            this.summary(r, data) +
            (r.enabled ? "" : " · " + l("Disabled", "Выключено")),
        });
        button(
          row,
          l("Edit", "Изменить"),
          () => this.editor(defs, r.id),
          "edit",
          false,
          "pencil",
        );
      }
    };
    draw();
    search.oninput = draw;
  }
  private types(defs: OrganizationDefinitions) {
    this.editGeneration = this.registry.generation;
    const data = structuredClone(defs.routing!),
      b = this.frame(l("Types and Inbox", "Типы и Входящие"));
    const inbox = field(
      b,
      l("Inbox folder (optional)", "Папка Входящие (необязательно)"),
      data.inbox ?? "",
      "inbox",
    );
    inbox.oninput = () => (data.inbox = inbox.value || null);
    const list = b.createDiv();
    const draw = () => {
      list.empty();
      for (const t of data.types) {
        const row = list.createDiv({ cls: "or-row" });
        row.createEl("code", { text: t.id });
        field(row, l("Label", "Название"), t.label, "label").oninput = (e) =>
          (t.label = (e.target as HTMLInputElement).value);
        button(
          row,
          l("Remove type", "Удалить тип"),
          () => {
            data.types = data.types.filter((x) => x !== t);
            draw();
          },
          "delete-type",
        );
      }
    };
    draw();
    const id = field(
        b,
        l("New stable ID", "Новый постоянный ID"),
        "",
        "new-id",
      ),
      label = field(b, l("Type name", "Название типа"), "", "new-label");
    button(
      b,
      l("Add type", "Добавить тип"),
      () => {
        data.types.push({ id: id.value, label: label.value });
        id.value = "";
        label.value = "";
        draw();
      },
      "add-type",
    );
    this.editorActions(defs, data);
  }
  private editor(defs: OrganizationDefinitions, id?: string) {
    this.editGeneration = this.registry.generation;
    const data = structuredClone(defs.routing!),
      original = data.rules.find((r) => r.id === id),
      r: RouteRule = original ?? {
        id: "",
        match: { typeId: data.types[0]?.id ?? "" },
        enabled: true,
        destination: { folder: "" },
        properties: {},
        tags: [],
      };
    const b = this.frame(l("Route editor", "Редактор маршрута")),
      grid = b.createDiv({ cls: "or-grid" }),
      left = panel(grid, l("Condition", "Условие")),
      right = panel(grid, l("Properties and tags", "Свойства и теги"));
    const code = field(left, l("Rule ID", "ID правила"), r.id, "id");
    code.disabled = !!original;
    const type = field(
        left,
        l("Type", "Тип"),
        r.match.typeId,
        "type",
        data.types.map((t) => [t.id, t.label]),
      ),
      project = field(
        left,
        l("Exact project (optional)", "Точный проект (необязательно)"),
        r.match.projectId ?? "",
        "project",
      ),
      dest = panel(left, l("Destination", "Назначение")),
      folder = field(
        dest,
        l("Destination folder", "Папка назначения"),
        r.destination.folder,
        "folder",
      ),
      template = field(
        dest,
        l("Template Markdown (optional)", "Markdown шаблона (необязательно)"),
        r.destination.templatePath ?? "",
        "template",
      );
    const enabled = left.createEl("label"),
      active = enabled.createEl("input", { type: "checkbox" });
    active.checked = r.enabled;
    enabled.createSpan({ text: l("Enabled", "Включено") });
    const props = right.createDiv();
    const inputs: {
      key: HTMLInputElement | HTMLSelectElement;
      value: HTMLInputElement | HTMLSelectElement;
      kind: HTMLInputElement | HTMLSelectElement;
    }[] = [];
    const prop = (key: string, value: string, kind: string) => {
      const row = props.createDiv({ cls: "or-property" });
      const entry = {
        key: field(row, l("Property", "Свойство"), key, "property"),
        kind: field(row, l("Value type", "Тип значения"), kind, "kind", [
          ["string", l("Text", "Текст")],
          ["number", l("Number", "Число")],
          ["boolean", "Boolean"],
        ]),
        value: field(row, l("Value", "Значение"), value, "value"),
      };
      inputs.push(entry);
      button(
        row,
        l("Remove", "Удалить"),
        () => {
          inputs.splice(inputs.indexOf(entry), 1);
          row.remove();
        },
        "remove-property",
      );
    };
    for (const [k, p] of Object.entries(r.properties))
      prop(k, String(p.value), typeof p.value);
    button(
      right,
      l("Add property", "Добавить свойство"),
      () => prop("", "", "string"),
      "add-property",
    );
    const tags = field(
      right,
      l("Allowed tags (comma-separated)", "Разрешённые теги (через запятую)"),
      r.tags.join(", "),
      "tags",
    );
    if (original)
      button(
        b,
        l("Review removal", "Проверить удаление"),
        () => {
          data.rules = data.rules.filter((x) => x !== r);
          this.saveEdit(defs, data);
        },
        "delete-rule",
      );
    button(
      b,
      l("Review change", "Проверить изменение"),
      () => {
        try {
          r.id = code.value;
          r.match = {
            typeId: type.value,
            ...(project.value ? { projectId: project.value } : {}),
          };
          r.destination = {
            folder: folder.value,
            ...(template.value ? { templatePath: template.value } : {}),
          };
          r.enabled = active.checked;
          r.tags = tags.value
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
          r.properties = Object.create(null) as RouteRule["properties"];
          for (const x of inputs) {
            const k = x.key.value,
              v = x.value.value;
            if (
              Object.prototype.hasOwnProperty.call(r.properties, k) ||
              (!v && x.kind.value !== "string") ||
              (x.kind.value === "boolean" && !["true", "false"].includes(v))
            )
              throw Error("invalid");
            r.properties[k] = {
              kind: "literal",
              value:
                x.kind.value === "number"
                  ? Number(v)
                  : x.kind.value === "boolean"
                    ? v === "true"
                    : v,
            };
          }
          if (!original) data.rules = [...data.rules.filter((x) => x !== r), r];
          this.saveEdit(defs, data);
        } catch (e) {
          this.error(e);
        }
      },
      "review-edit",
      true,
    );
    button(
      b,
      l("Cancel", "Отменить"),
      () => (defs === this.draft ? this.draftView() : this.show()),
      "back",
    );
  }
  private editorActions(defs: OrganizationDefinitions, data: Routing) {
    button(
      this.body,
      l("Review change", "Проверить изменение"),
      () => this.saveEdit(defs, data),
      "review-edit",
      true,
    );
    button(
      this.body,
      l("Cancel", "Отменить"),
      () => (defs === this.draft ? this.draftView() : this.show()),
      "back",
    );
  }
  private checkDraft(defs: OrganizationDefinitions) {
    requireOrganizationDefinitions(defs);
    validateDestinations(this.app, defs);
  }
  private saveEdit(defs: OrganizationDefinitions, routing: Routing) {
    try {
      if (
        defs !== this.draft &&
        this.editGeneration !== this.registry.generation
      )
        throw Error("changed");
      validateRouting(routing);
      this.checkDraft({ ...defs, version: 2, routing });
      if (defs === this.draft) {
        this.draft.routing = routing;
        this.draftView();
      } else this.reviewRouting(routing, defs);
    } catch (e) {
      this.error(e);
    }
  }
  private reviewRouting(
    routing: Routing,
    expected = this.registry.definitions,
  ) {
    this.guarded(async () => {
      const v = this.version,
        rev = this.registry.revision,
        source = await this.native.read();
      if (
        !expected ||
        JSON.stringify(parseOrganizationDocument(source.content)) !==
          JSON.stringify(expected) ||
        rev !== this.registry.revision
      )
        throw Error("changed");
      this.checkDraft({ ...expected, version: 2, routing });
      const plan = await this.native.plan(source, {
        kind: "routing",
        key: null,
        value: routing,
      });
      if (!this.live(v)) return;
      new RegistryApplyModal(
        this.app,
        this.service,
        (current) => this.service.registry!.review(plan, current),
        this.history,
        () => {
          if (this.live(v)) this.show();
        },
      ).open();
    });
  }
  private test(defs: OrganizationDefinitions) {
    const grid = this.body.createDiv({ cls: "or-grid" }),
      controls = panel(grid, tabs.test()),
      result = panel(grid, l("Calculation", "Результат"));
    const data = defs.routing ?? emptyRouting(),
      i = this.input;
    if (!data.types.some((t) => t.id === i.typeId))
      i.typeId = data.types[0]?.id ?? "";
    const type = field(
        controls,
        l("Type", "Тип"),
        i.typeId,
        "type",
        data.types.map((t) => [t.id, t.label]),
      ),
      project = field(
        controls,
        l("Project (optional)", "Проект (необязательно)"),
        i.projectId ?? "",
        "project",
      ),
      title = field(
        controls,
        l("Note title", "Название заметки"),
        i.title,
        "title",
      );
    const output = result.createDiv({ attr: { "aria-live": "polite" } });
    let serial = 0;
    this.invalidate = () => {
      serial++;
      output.setText(
        l(
          "Calculate again for current inputs.",
          "Рассчитайте заново для текущих данных.",
        ),
      );
    };
    this.invalidatePath = (path) => {
      const targets = [
        this.registry.path,
        data.inbox,
        ...data.rules.flatMap((r) => [
          r.destination.folder,
          r.destination.templatePath,
          r.destination.folder +
            "/" +
            this.input.title +
            (this.input.title.toLowerCase().endsWith(".md") ? "" : ".md"),
        ]),
      ];
      if (targets.some((t) => t && (t === path || t.startsWith(path + "/"))))
        this.invalidate?.();
    };
    const update = () => {
      this.input = {
        typeId: type.value,
        projectId: project.value,
        title: title.value,
      };
      this.invalidate?.();
    };
    type.onchange = update;
    project.oninput = update;
    title.oninput = update;
    button(
      controls,
      l("Calculate", "Рассчитать"),
      () =>
        this.guarded(async () => {
          update();
          const turn = serial,
            v = this.version;
          const r = await this.registry.resolve(this.input);
          if (!this.live(v) || turn !== serial) return;
          output.empty();
          const labels = {
            resolved: l("Route found", "Правило найдено"),
            unmatched: l("No matching rule", "Правило не найдено"),
            conflict: l("Conflicting rules", "Конфликт правил"),
            blocked: l("Blocked", "Заблокировано"),
            stale: l("Source changed", "Источник изменился"),
          };
          output.createEl("h4", {
            text: labels[r.status],
            attr: { "data-or-status": r.status },
          });
          if (r.suggestedInbox)
            output.createEl("p", {
              text: l("Suggested Inbox", "Предлагаемая папка Входящие"),
            });
          output.createEl("code", { text: r.path ?? r.suggestedInbox ?? "—" });
          output.createEl("p", {
            text: [
              routeReason(r.reason),
              ...r.ruleIds,
              this.registry.path,
              this.registry.sourceRevision,
            ]
              .filter(Boolean)
              .join(" · "),
          });
          if (r.properties)
            output.createEl("pre", {
              text: JSON.stringify(r.properties, null, 2),
            });
          if (r.tags?.length) output.createDiv({ text: r.tags.join(", ") });
          if (r.templatePath) output.createEl("code", { text: r.templatePath });
        }),
      "calculate",
      true,
      "play",
    );
  }
}
