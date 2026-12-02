import {
  FuzzySuggestModal,
  Modal,
  Setting,
  setIcon,
  type App,
  type TFile,
} from "obsidian";
import {
  defaultSystem,
  group,
  label as l,
  semanticText,
  stateName,
  outputFormat,
  title,
  workflowIds,
  type Workflow,
} from "./catalog";
import { lineDiff } from "./diff";
import { type PromptRegistry, type PromptTicket } from "./registry";
import { sampleRequest } from "./preview";

type Tab = "edit" | "diff" | "preview";
type Draft = { ticket: PromptTicket; text: string };
const draftsByLeaf = new WeakMap<object, Map<Workflow, Draft>>();
function button(
  parent: HTMLElement,
  name: string,
  action: () => void,
  attr: string,
  primary = false,
) {
  const b = parent.createEl("button", {
    text: name,
    cls: primary ? "mod-cta" : "",
    attr: { "data-instruction": attr, type: "button" },
  });
  b.onclick = action;
  return b;
}
class MarkdownPicker extends FuzzySuggestModal<TFile> {
  constructor(
    app: App,
    private choose: (file: TFile) => void,
  ) {
    super(app);
    this.setPlaceholder(l("Найти Markdown…", "Find Markdown…"));
  }
  getItems() {
    return this.app.vault.getMarkdownFiles();
  }
  getItemText(f: TFile) {
    return f.path;
  }
  onChooseItem(f: TFile) {
    this.choose(f);
  }
}
class SourceModal extends Modal {
  constructor(
    app: App,
    private registry: PromptRegistry,
    private ticket: PromptTicket,
    private body: string,
    private done: () => void,
    private reset = false,
  ) {
    super(app);
  }
  onOpen() {
    const root = this.contentEl;
    this.setTitle(
      this.reset
        ? l(
            "Восстановить встроенную инструкцию?",
            "Restore the built-in instruction?",
          )
        : l("Подключить Markdown", "Link Markdown"),
    );
    const error = root.createDiv({ attr: { role: "alert" } });
    let busy = false;
    const run = async (fn: () => Promise<void>) => {
      if (busy) return;
      busy = true;
      try {
        await fn();
        this.close();
        this.done();
      } catch (e) {
        error.setText(String(e instanceof Error ? e.message : e));
      } finally {
        busy = false;
      }
    };
    if (this.reset) {
      root.createEl("p", {
        text: l(
          "Операция вернётся к встроенному тексту. Подключённый файл сохранится в хранилище.",
          "The operation will use the built-in text. Your linked Markdown stays in the vault.",
        ),
      });
    }
    let path =
      this.ticket.binding?.kind === "file"
        ? this.ticket.binding.path
        : "Veynrel Instructions/" + this.ticket.id + ".md";
    if (!this.reset) {
      root.createEl("p", {
        text: l(
          "Выберите отдельную папку инструкций. Veynrel исключит её из анализа заметок. Сохранённый файл станет активным источником.",
          "Choose a dedicated instructions folder. Veynrel excludes it from note analysis. The saved file becomes the active source.",
        ),
      });
      const field = new Setting(root).setName(l("Путь к файлу", "File path"));
      field.addText((x) =>
        x.setValue(path).onChange((v) => {
          path = v;
        }),
      );
      field.addExtraButton((b) =>
        b
          .setIcon("folder-open")
          .setTooltip(l("Выбрать файл", "Choose file"))
          .onClick(() =>
            new MarkdownPicker(this.app, (f) => {
              path = f.path;
              field.controlEl.querySelector("input")!.value = path;
            }).open(),
          ),
      );
      const folder = () =>
        path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      button(
        root,
        l("Создать и подключить", "Create and link"),
        () =>
          void run(() =>
            this.registry.create(this.ticket, folder(), path, this.body),
          ),
        "create",
      );
      button(
        root,
        l("Подключить существующий", "Link existing"),
        () =>
          void run(() =>
            this.registry.set(this.ticket, {
              kind: "file",
              path,
              folder: folder(),
            }),
          ),
        "link",
        true,
      );
    } else
      button(
        root,
        l("Восстановить", "Restore"),
        () => void run(() => this.registry.set(this.ticket)),
        "confirm-reset",
        true,
      );
    button(root, l("Отмена", "Cancel"), () => this.close(), "cancel-modal");
  }
  onClose() {
    this.contentEl.empty();
  }
}
class FolderModal extends Modal {
  constructor(
    app: App,
    private registry: PromptRegistry,
  ) {
    super(app);
  }
  onOpen() {
    this.setTitle(l("Папки инструкций", "Instructions folders"));
    for (const folder of this.registry.folders()) {
      const section = this.contentEl.createDiv(),
        row = new Setting(section).setName(folder);
      row.addButton((b) =>
        b
          .setButtonText(l("Проверить папку", "Inspect folder"))
          .onClick(async () => {
            b.setDisabled(true);
            try {
              const summary = await this.registry.inspectFolder(folder);
              section.createEl("p", {
                text:
                  l("Заметок в папке: ", "Notes in folder: ") + summary.count,
              });
              button(
                section,
                l("Вернуть папку в анализ", "Include folder in analysis"),
                () =>
                  void summary
                    .release()
                    .then(() => this.close())
                    .catch((e) => {
                      section.createEl("p", { text: String(e) });
                    }),
                "include-folder",
              );
            } catch (e) {
              section.createEl("p", { text: String(e) });
              b.setDisabled(false);
            }
          }),
      );
    }
  }
  onClose() {
    this.contentEl.empty();
  }
}
export class InstructionView {
  readonly element: HTMLElement;
  private id: Workflow = "style";
  private tab: Tab = "edit";
  private query = "";
  private filter = "all";
  private narrowDetail = false;
  private drafts: Map<Workflow, Draft>;
  private errors = new Map<Workflow, string>();
  private active = "";
  private ticket: PromptTicket;
  private serial = 0;
  private unsubscribe: () => void;
  private message = "";
  private sample = l("Вода замерзает при 0 °C.", "Water freezes at 0 °C.");
  constructor(
    private registry: PromptRegistry,
    parent: HTMLElement,
    leaf: object,
  ) {
    this.element = parent.createDiv({ cls: "veynrel-instructions" });
    this.ticket = registry.ticket(this.id, false);
    this.drafts = draftsByLeaf.get(leaf) ?? new Map<Workflow, Draft>();
    draftsByLeaf.set(leaf, this.drafts);
    this.unsubscribe = registry.subscribe((changed) => {
      if (changed === this.id) void this.load();
      else this.catalog();
    });
    void this.load();
  }
  selectRecall() {
    this.id = "recall";
    this.tab = "edit";
    this.narrowDetail = true;
    void this.load();
  }
  dispose() {
    this.serial++;
    this.unsubscribe();
  }
  private async load() {
    const seq = ++this.serial,
      id = this.id;
    this.ticket = this.registry.ticket(id);
    try {
      const value = await this.ticket.resolve();
      if (seq !== this.serial) return;
      this.active = value ?? semanticText(id);
      this.errors.delete(id);
    } catch (e) {
      if (seq !== this.serial) return;
      this.active = "";
      this.errors.set(id, e instanceof Error ? e.message : String(e));
    }
    this.render();
  }
  private async inspectBindings() {
    for (const id of workflowIds) {
      const ticket = this.registry.ticket(id, false);
      if (!ticket.binding) continue;
      try {
        await ticket.resolve();
        if (ticket.current()) this.errors.delete(id);
      } catch (error) {
        if (ticket.current())
          this.errors.set(
            id,
            error instanceof Error ? error.message : String(error),
          );
      }
    }
    this.catalog();
  }
  private catalog() {
    const list = this.element.querySelector<HTMLElement>(".vi-list");
    if (!list) return;
    list.empty();
    const found = workflowIds.filter((id) => {
      const binding = this.registry.binding(id);
      return (
        (this.filter === "all" ||
          (this.filter === "changed" && binding) ||
          (this.filter === "error" && this.errors.has(id))) &&
        (title(id) + " " + id)
          .toLocaleLowerCase()
          .includes(this.query.toLocaleLowerCase())
      );
    });
    const count = this.element.querySelector(".vi-count");
    if (count)
      count.textContent = l("Операции", "Operations") + " · " + found.length;
    for (const g of new Set(found.map(group))) {
      list.createEl("h4", { text: g });
      for (const id of found.filter((w) => group(w) === g)) {
        const row = button(
          list,
          "",
          () => {
            this.id = id;
            this.narrowDetail = true;
            this.message = "";
            void this.load().then(() =>
              this.element.querySelector<HTMLElement>(".vi-heading")?.focus(),
            );
          },
          id,
        );
        row.setAttr("aria-pressed", id === this.id ? "true" : "false");
        const icon = row.createSpan();
        setIcon(
          icon,
          id === "style" ? "sparkles" : id === "recall" ? "layers" : "text",
        );
        const text = row.createSpan();
        text.createEl("strong", { text: title(id) });
        text.createEl("small", {
          text: this.errors.has(id)
            ? l("Ошибка", "Error")
            : this.drafts.has(id)
              ? l("Черновик", "Draft")
              : stateName(this.registry.binding(id)?.kind),
        });
      }
    }
  }
  private render() {
    const root = this.element;
    root.empty();
    root.dataset.detail = String(this.narrowDetail);
    root.createEl("h1", { text: l("Инструкции", "Instructions") });
    root.createEl("p", {
      cls: "vi-sub",
      text: l(
        "Настройки промптов для инструментов Veynrel",
        "Prompt settings for Veynrel tools",
      ),
    });
    if (this.registry.scopeError)
      root.createEl("p", {
        text: this.registry.scopeError,
        attr: { role: "alert" },
      });
    const grid = root.createDiv({ cls: "vi-grid" }),
      nav = grid.createEl("nav", {
        cls: "vi-catalog",
        attr: { "aria-label": l("Каталог инструкций", "Instruction catalog") },
      });
    nav.createEl("strong", { cls: "vi-count" });
    const input = nav.createEl("input", {
      type: "search",
      attr: {
        placeholder: l("Найти операцию…", "Find an operation…"),
        "aria-label": l("Найти операцию", "Find an operation"),
      },
    });
    input.value = this.query;
    input.oninput = () => {
      this.query = input.value;
      this.catalog();
    };
    const filters = nav.createDiv({ cls: "vi-tabs" });
    for (const [v, n] of [
      ["all", l("Все", "All")],
      ["changed", l("Изменённые", "Changed")],
      ["error", l("Ошибки", "Errors")],
    ])
      button(
        filters,
        n,
        () => {
          this.filter = v;
          if (v === "error") void this.inspectBindings();
          this.render();
          this.element
            .querySelector<HTMLElement>('[data-instruction="' + v + '"]')
            ?.focus();
        },
        v,
      ).setAttr("aria-pressed", String(this.filter === v));
    nav.createDiv({ cls: "vi-list" });
    if (this.registry.folders().length)
      button(
        nav,
        l("Папки инструкций", "Instruction folders"),
        () => new FolderModal(this.registry.app, this.registry).open(),
        "folders",
      );
    this.catalog();
    const detail = grid.createDiv({ cls: "vi-detail" }),
      back = button(
        detail,
        l("← К каталогу", "← Catalog"),
        () => {
          this.narrowDetail = false;
          this.render();
          this.element
            .querySelector<HTMLElement>('[data-instruction="' + this.id + '"]')
            ?.focus();
        },
        "catalog",
      );
    back.addClass("vi-mobile");
    const draft = this.drafts.get(this.id),
      bad = this.errors.get(this.id),
      binding = this.ticket.binding,
      changed = !!draft && !draft.ticket.current();
    const top = detail.createDiv({ cls: "vi-title" });
    setIcon(top.createSpan(), "sliders-horizontal");
    top.createEl("h2", {
      cls: "vi-heading",
      text: title(this.id),
      attr: { tabindex: "-1" },
    });
    top.createEl("small", {
      text: draft ? l("Черновик", "Draft") : stateName(binding?.kind),
    });
    const tabs = detail.createDiv({ cls: "vi-tabs" });
    for (const [key, n] of [
      ["edit", l("Редактор", "Editor")],
      ["diff", l("Сравнение", "Compare")],
      ["preview", l("Итоговый запрос", "Request preview")],
    ] as const)
      button(
        tabs,
        n,
        () => {
          this.tab = key;
          this.render();
          this.element
            .querySelector<HTMLElement>('[data-instruction="tab-' + key + '"]')
            ?.focus();
        },
        "tab-" + key,
      ).setAttr("aria-pressed", String(this.tab === key));
    if (bad || changed || this.message)
      detail.createEl("p", {
        cls: "vi-message",
        text:
          bad ||
          (changed
            ? l(
                "Источник изменился. Черновик сохранён. Скопируйте его или загрузите актуальный текст.",
                "Source changed. Your draft is retained. Copy it or reload the current text.",
              )
            : this.message),
        attr: { role: "status" },
      });
    const text = draft?.text ?? this.active,
      content = detail.createDiv({
        cls: this.tab === "edit" ? "vi-content" : "vi-panel",
      });
    const save = async () => {
      if (!draft) return;
      const savedId = draft.ticket.id;
      try {
        await this.registry.set(draft.ticket, {
          kind: "local",
          text: draft.text,
        });
        if (this.drafts.get(savedId) === draft) this.drafts.delete(savedId);
        if (this.id !== savedId) return;
        this.message = "";
        await this.load();
      } catch (e) {
        this.message = String(e instanceof Error ? e.message : e);
        this.render();
      }
    };
    if (this.tab === "edit") {
      const panel = content.createDiv({ cls: "vi-panel" }),
        head = panel.createDiv({ cls: "vi-row" });
      head.createEl("h3", { text: l("Инструкция", "Instruction") });
      if (!draft && !bad)
        button(
          head,
          binding?.kind === "file"
            ? l("Локальная копия", "Edit a local copy")
            : l("Изменить", "Edit"),
          () => {
            this.drafts.set(this.id, {
              ticket: this.ticket,
              text: this.active,
            });
            this.render();
            this.element.querySelector("textarea")?.focus();
          },
          "edit",
        );
      if (draft) {
        const field = panel.createEl("textarea", {
          attr: {
            "aria-label": l("Текст инструкции", "Instruction text"),
            maxlength: "16000",
            spellcheck: "false",
          },
        });
        field.value = draft.text;
        field.oninput = () => {
          draft.text = field.value;
          counter.setText(field.value.length + " " + l("симв.", "chars"));
        };
      } else
        panel.createEl("pre", {
          text:
            text ||
            (bad
              ? "—"
              : l(
                  "Дополнительная инструкция отсутствует",
                  "No additional instruction",
                )),
        });
      const foot = panel.createDiv({ cls: "vi-row" }),
        counter = foot.createEl("small", {
          text: text.length + " " + l("симв.", "chars"),
        });
      button(
        foot,
        l("Копировать", "Copy"),
        () => {
          void root.ownerDocument.defaultView?.navigator.clipboard.writeText(
            text,
          );
        },
        "copy",
      );
      if (draft) {
        button(
          foot,
          changed
            ? l("Загрузить актуальную", "Reload current")
            : l("Отмена", "Cancel"),
          () => {
            this.drafts.delete(this.id);
            void this.load();
          },
          "cancel",
        );
        button(
          foot,
          l("Сохранить", "Save"),
          () => void save(),
          "save",
          true,
        ).disabled = changed;
      }
      const source = content.createEl("aside", { cls: "vi-panel vi-source" });
      source.createEl("h3", { text: l("Активный источник", "Active source") });
      source.createEl("strong", { text: stateName(binding?.kind) });
      if (binding?.kind === "file") {
        source.createEl("code", { text: binding.path });
        button(
          source,
          l("Открыть файл", "Open file"),
          () => {
            const f = this.registry.app.vault.getFileByPath(binding.path);
            if (f) void this.registry.app.workspace.getLeaf("tab").openFile(f);
          },
          "open-file",
        );
      }
      button(
        source,
        l("Подключить Markdown…", "Link Markdown…"),
        () =>
          new SourceModal(
            this.registry.app,
            this.registry,
            this.ticket,
            text,
            () => void this.load(),
          ).open(),
        "attach",
      );
      if (binding !== undefined || bad)
        button(
          source,
          l("Восстановить встроенную", "Restore built-in"),
          () =>
            new SourceModal(
              this.registry.app,
              this.registry,
              this.ticket,
              text,
              () => void this.load(),
              true,
            ).open(),
          "reset",
        );
    } else if (this.tab === "diff") {
      if (bad && !draft) return;
      const changes = lineDiff(semanticText(this.id), text);
      content.createEl("h3", {
        text: l("Сравнение со встроенной", "Compare with built-in"),
      });
      content.createEl("small", {
        text: changes.every((row) => row.kind === "same")
          ? l("Различий нет", "No differences")
          : `+ ${changes.filter((c) => c.kind === "add").length}   − ${changes.filter((c) => c.kind === "remove").length}`,
      });
      const panes = content.createDiv({ cls: "vi-diff" });
      for (const side of ["before", "after"] as const) {
        const pane = panes.createDiv();
        pane.createEl("h4", {
          text:
            side === "before"
              ? stateName()
              : draft
                ? l("Черновик", "Draft")
                : stateName(binding?.kind),
        });
        for (const row of changes) {
          const n = row[side];
          if (n !== undefined)
            pane.createEl("pre", {
              cls: "vi-" + row.kind,
              text: `${row.kind === "same" ? " " : row.kind === "add" ? "+" : "−"} ${n}  ${row.line}`,
            });
        }
      }
    } else if (!bad || draft) {
      content.createEl("h3", {
        text: l(
          "Предпросмотр без запроса к модели",
          "Local request preview · no model call",
        ),
      });
      content.createEl("small", {
        text: draft
          ? l("Черновик · локальный пример", "Draft · local example")
          : l(
              "Активная инструкция · локальный пример",
              "Active instruction · local example",
            ),
      });
      const sampleLabel = content.createEl("label", {
        text:
          this.id === "dataview"
            ? l("Пример задачи", "Sample task")
            : this.id === "audit"
              ? l("Пример названия заметки", "Sample note title")
              : l("Пример материала", "Sample material"),
      });
      const example = sampleLabel.createEl("input", {
        attr: { "aria-label": l("Пример материала", "Sample material") },
      });
      example.value = this.sample;
      const roles = content.createDiv();
      const show = () => {
        roles.empty();
        const req = sampleRequest(
          this.id,
          this.sample,
          draft ? text : binding ? text : undefined,
          !draft && this.ticket.legacyRecall,
        );
        for (const key of ["system", "user"] as const) {
          roles.createEl("h4", { text: key === "system" ? "System" : "User" });
          roles.createEl("pre", { text: req[key] });
        }
      };
      example.oninput = () => {
        this.sample = example.value;
        show();
      };
      show();
      content.createEl("small", {
        text:
          l("Формат ответа", "Response format") + " · " + outputFormat(this.id),
      });
    }
    if (this.tab === "edit" || this.tab === "preview") {
      const rules = detail.createEl("details", { cls: "vi-rules" });
      rules.createEl("summary", {
        text: l("Неизменяемые условия операции", "Fixed execution rules"),
      });
      const system = defaultSystem(this.id),
        prefix = semanticText(this.id);
      rules.createEl("pre", {
        text:
          (prefix && system.startsWith(prefix)
            ? system.slice(prefix.length).trim()
            : system) ||
          l(
            "Роли и проверка результата заданы инструментом.",
            "The tool controls roles and validates the result.",
          ),
      });
    }
  }
}
