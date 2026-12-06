import { ApiRequestError } from "../api";
import { OrganizationModal, preferenceHint } from "../organizationApply/view";
import { sessionInput } from "../organizationApply/plan";
import type { OrganizationApply } from "../organizationApply/service";
import { Modal, SuggestModal, setIcon, type App, type TFile } from "obsidian";
import { routeReason } from "../consolidation/routeReason";
import { localLabel as l } from "../i18n";
import { MaterialSession, type Consent } from "./session";
import type { Fields, Option } from "./contract";

const title = () => l("Разобрать материал", "Classify material");
const messages: Record<string, [string, string]> = {
  "registry-missing": ["Файл правил не найден.", "Rules file not found."],
  "registry-changed": [
    "Файл правил изменился. Откройте актуальную версию.",
    "Rules changed. Review the current file.",
  ],
  "registry-unsupported": [
    "Версия документа правил не поддерживается.",
    "Unsupported rules document version.",
  ],
  "registry-invalid": [
    "Не удалось проверить документ правил.",
    "The rules document is invalid.",
  ],
  rules: [
    "Нет действующих маршрутов. Подключите правила хранилища.",
    "No active routes. Connect vault rules.",
  ],
  stale: [
    "Предложение устарело. Подготовьте материал заново.",
    "The proposal expired. Prepare the material again.",
  ],
  source: [
    "Не удалось прочитать сохранённую заметку.",
    "The saved note could not be read.",
  ],
  dirty: [
    "Сначала сохраните изменения в редакторе.",
    "Save the open editor first.",
  ],
  excluded: [
    "Эту заметку нельзя использовать как источник.",
    "This note is outside the permitted scope.",
  ],
  material: [
    "Нужен непустой текст до 16 000 символов UTF-16.",
    "Enter up to 16,000 UTF-16 units of text.",
  ],
  limit: [
    "Превышен лимит. Сократите материал, каталог или контекст.",
    "Limit exceeded. Narrow the material, catalog or context.",
  ],
  fields: [
    "Выберите тип и проект из каталога.",
    "Choose a type and project from the catalog.",
  ],
  title: [
    "Введите допустимое название заметки без пути.",
    "Enter a valid note title without a path.",
  ],
  metadata: [
    "Не удалось проверить свойства Markdown.",
    "Could not verify the Markdown properties.",
  ],
  query: [
    "Для поиска нужно до 2 000 кодовых точек. Сократите запрос.",
    "Search accepts up to 2,000 code points. Shorten the query.",
  ],
  index: [
    "Нужен совместимый готовый индекс. Можно выбрать фрагмент вручную.",
    "A compatible ready index is required. You can select an excerpt manually.",
  ],
  context: [
    "Фрагмент недоступен. Выберите другую заметку.",
    "Excerpt unavailable. Choose another note.",
  ],
  model: [
    "Модель не настроена. Выберите назначение вручную.",
    "No model configured. Choose the classification manually.",
  ],
  invalid: [
    "Ответ не прошёл проверку. Доступен ручной выбор.",
    "The response failed validation. Manual classification is available.",
  ],
  transport: [
    "Запрос не завершён. Повтор требует нового согласия.",
    "The request did not complete. A retry requires new consent.",
  ],
};
function button(
  root: HTMLElement,
  key: string,
  label: string,
  click: () => void,
  primary = false,
) {
  const b = root.createEl("button", {
    text: label,
    cls: primary ? "mod-cta" : "",
    attr: { type: "button", "data-classify": key },
  });
  b.onclick = click;
  return b;
}
function heading(root: HTMLElement, icon: string, label: string) {
  const h = root.createEl("h3");
  setIcon(h.createSpan(), icon);
  h.createSpan({ text: label });
}
function row(root: HTMLElement, key: string, value: string) {
  root.createEl("dt", { text: key });
  root.createEl("dd", { text: value });
}
function notePicker(
  session: MaterialSession,
  folder: string,
  choose: (path: string) => void,
) {
  const files = session.app.vault.getMarkdownFiles();
  const picker = new (class extends SuggestModal<TFile> {
    getSuggestions(query: string) {
      const found: TFile[] = [],
        q = query.trim().toLowerCase();
      for (const f of files) {
        if (f.path.toLowerCase().includes(q) && session.eligible(f, folder)) {
          found.push(f);
          if (found.length >= 40) break;
        }
      }
      return found;
    }
    renderSuggestion(f: TFile, el: HTMLElement) {
      el.setText(f.path);
    }
    onChooseSuggestion(f: TFile) {
      choose(f.path);
    }
  })(session.app);
  picker.limit = 40;
  picker.setPlaceholder(l("Найти заметку по пути", "Find a note by path"));
  return picker;
}
class ExcerptModal extends Modal {
  constructor(
    app: App,
    private source: import("../consolidation/savedNote").SavedNote,
    private accept: (start: number, end: number) => void,
  ) {
    super(app);
  }
  onOpen() {
    this.setTitle(l("Выбрать фрагмент", "Choose excerpt"));
    const r = this.contentEl;
    r.createEl("p", { text: this.source.path });
    r.createEl("p", {
      text: l(
        "Выделите до 800 символов для контекста.",
        "Select up to 800 UTF-16 units for context.",
      ),
    });
    const area = r.createEl("textarea", {
      cls: "classify-excerpt-source",
      attr: { "aria-label": l("Текст заметки", "Note text") },
    });
    // Native textareas normalize CRLF. Convert selected offsets back to the exact saved string.
    area.value = this.source.content;
    area.readOnly = true;
    const offsets = [0];
    for (let i = 0; i < this.source.content.length; i++) {
      if (
        this.source.content[i] === "\r" &&
        this.source.content[i + 1] === "\n"
      )
        i++;
      offsets.push(i + 1);
    }
    const status = r.createEl("p", { attr: { role: "status" } });
    const bar = r.createDiv({ cls: "modal-button-container" });
    button(bar, "cancel-fragment", l("Отмена", "Cancel"), () => this.close());
    const add = button(
      bar,
      "add-fragment",
      l("Добавить фрагмент", "Add excerpt"),
      () => {
        const a = offsets[area.selectionStart],
          b = offsets[area.selectionEnd];
        if (!add.disabled) {
          this.close();
          this.accept(a, b);
        }
      },
      true,
    );
    const sync = () => {
      const n = offsets[area.selectionEnd] - offsets[area.selectionStart];
      status.setText(n + " / 800");
      add.disabled =
        !n ||
        n > 800 ||
        !area.value.slice(area.selectionStart, area.selectionEnd).trim();
    };
    area.focus();
    area.setSelectionRange(0, Math.min(800, area.value.length));
    area.onselect = sync;
    area.onkeyup = sync;
    area.onmouseup = sync;
    sync();
  }
}
class ConsentModal extends Modal {
  confirmed = false;
  constructor(
    app: App,
    private review: Consent,
    private done: (ok: boolean) => void,
  ) {
    super(app);
  }
  onOpen() {
    const c = this.review,
      r = this.contentEl;
    this.modalEl.addClass("veynrel-classify-consent");
    this.setTitle(
      c.kind === "llm"
        ? l("Подтвердите анализ", "Confirm analysis")
        : l("Поиск связанного материала", "Find related material"),
    );
    const dl = r.createEl("dl");
    row(dl, l("Получатель", "Recipient"), c.recipient);
    row(dl, l("Модель", "Model"), c.model);
    row(
      dl,
      l("Источник", "Source"),
      c.source === "pasted" ? l("Вставленный текст", "Pasted text") : c.source,
    );
    row(
      dl,
      l("Запрос", "Request"),
      c.kind === "llm"
        ? l(
            "1 запрос · до 2 048 токенов ответа",
            "1 request · up to 2,048 output tokens",
          )
        : l(
            "1 векторный запрос · до 2 000 кодовых точек",
            "1 embedding query · up to 2,000 code points",
          ),
    );
    row(
      dl,
      l("Размер запроса", "Request size"),
      new TextEncoder().encode(c.payload).length + " B",
    );
    if (c.kind === "llm") {
      row(
        dl,
        l("Выбранные фрагменты", "Selected excerpts"),
        String(c.contextCount),
      );
      row(dl, l("Инструкция", "Instruction"), c.instruction);
    }
    const details = r.createEl("details");
    details.createEl("summary", {
      text: l("Посмотреть отправляемые данные", "Review exact payload"),
    });
    details.createEl("pre", {
      text: JSON.stringify(JSON.parse(c.payload), null, 2),
    });
    const label = r.createEl("label"),
      agree = label.createEl("input", {
        attr: { type: "checkbox", "data-classify": "agree" },
      });
    label.appendText(
      " " +
        l(
          "Я согласен на отправку указанных данных",
          "I agree to send the data shown",
        ),
    );
    const bar = r.createDiv({ cls: "modal-button-container" });
    button(bar, "cancel", l("Отмена", "Cancel"), () => this.close());
    const ok = button(
      bar,
      "send",
      l("Отправить запрос", "Send request"),
      () => {
        if (agree.checked) {
          this.confirmed = true;
          this.close();
        }
      },
      true,
    );
    ok.disabled = true;
    agree.onchange = () => {
      ok.disabled = !agree.checked;
    };
  }
  onClose() {
    this.contentEl.empty();
    this.done(this.confirmed);
  }
}

export class MaterialView {
  readonly element: HTMLElement;
  private session: MaterialSession;
  private fields: Fields = { typeId: "", projectId: null, title: "" };
  private option?: Option;
  private editing = false;
  private message = "";
  private loading = false;
  private attempt = 0;
  private dialog?: Modal;
  private organizationDialog?: OrganizationModal;
  private pane!: HTMLElement;
  private output!: HTMLElement;
  constructor(
    root: HTMLElement,
    session: (changed: (expired: boolean) => void) => MaterialSession,
    private rules: () => void,
    private back: () => void,
    private apply?: OrganizationApply,
  ) {
    this.element = root.createDiv({ cls: "veynrel-classify" });
    this.session = session((expired) =>
      expired ? this.stale() : this.render(),
    );
    this.render();
  }
  capture(source: import("../floating/editorSource").EditorSource | undefined) {
    this.session.captured = source;
    this.render();
  }
  private stale() {
    this.attempt++;
    this.loading = false;
    this.dialog?.close();
    this.dialog = undefined;
    this.option = undefined;
    this.editing = false;
    this.message = l(...messages.stale);
    this.render();
  }
  suspend() {
    this.organizationDialog?.close();
    this.attempt++;
    this.session.cancel();
    this.dialog?.close();
    this.dialog = undefined;
    this.loading = false;
    this.option = undefined;
    this.editing = false;
    this.render();
  }
  dispose() {
    this.organizationDialog?.close();
    this.attempt++;
    this.session.dispose();
    this.dialog?.close();
    this.element.remove();
  }
  private async act(fn: () => Promise<void>) {
    const id = ++this.attempt,
      focus =
        this.element.ownerDocument.activeElement?.getAttribute("data-classify");
    this.message = "";
    try {
      await fn();
    } catch (e) {
      if (id === this.attempt) {
        const key = e instanceof Error ? e.message : "";
        this.message = e instanceof ApiRequestError ? e.message
          : e instanceof Error && e.name === "TimeoutError"
            ? l("Время ожидания истекло. Проверьте состояние или выберите вручную.", "Request timed out. Check the status or choose manually.")
            : l(
          ...(messages[key] ??
            (this.session.registry.definitions
              ? messages.transport
              : messages.rules)),
        );
      }
    } finally {
      if (id === this.attempt && this.session.active) {
        this.loading = false;
        this.render();
        if (
          focus &&
          !this.dialog &&
          this.element.ownerDocument.activeElement ===
            this.element.ownerDocument.body
        )
          this.element
            .querySelector<HTMLElement>('[data-classify="' + focus + '"]')
            ?.focus();
      }
    }
  }
  private pick(context = false) {
    void this.act(async () => {
      const id = this.attempt,
        folder = await this.session.templateFolder();
      if (id !== this.attempt) return;
      const modal = notePicker(this.session, folder, (path) => {
        if (id !== this.attempt) return;
        void this.act(async () => {
          if (context) {
            const serial = this.attempt,
              note = await this.session.excerptSource(path);
            if (serial !== this.attempt) return;
            this.dialog = new ExcerptModal(this.session.app, note, (a, b) => {
              if (serial === this.attempt)
                void this.act(() =>
                  this.session.manualContext(path, a, b, note),
                );
            });
            this.dialog.open();
          } else {
            await this.session.selectNote(path);
            this.editing = false;
            this.option = undefined;
          }
        });
      });
      this.dialog = modal;
      modal.open();
    });
  }
  private async consent(c: Consent, trigger: string) {
    const id = this.attempt;
    const ok = await new Promise<boolean>((resolve) => {
      this.dialog = new ConsentModal(this.session.app, c, resolve);
      this.dialog.open();
    });
    this.dialog = undefined;
    if (id !== this.attempt || !this.session.active) return;
    if (!ok) {
      this.session.cancel();
      this.element.win.setTimeout(
        () =>
          this.element
            .querySelector<HTMLElement>('[data-classify="' + trigger + '"]')
            ?.focus(),
        0,
      );
      return;
    }
    this.loading = true;
    this.render();
    await this.session.classifyAfterConsent(c);
    if (c.kind === "llm") {
      const result = this.session.result!;
      this.editing = true;
      this.option = undefined;
      this.fields = { typeId: "", projectId: null, title: "" };
      if (result.status === "classified" && result.primary)
        await this.useOption(result.primary);
    }
  }
  private async useOption(o: Option) {
    this.fields = { typeId: o.typeId, projectId: o.projectId, title: o.title };
    this.option = o;
    await this.session.resolveProposal(this.fields, o);
  }
  private render() {
    const r = this.element;
    r.empty();
    const header = r.createEl("header");
    header.createEl("h2", { text: title() });
    button(header, "rules", l("Правила хранилища", "Vault rules"), this.rules);
    r.createEl("p", {
      cls: "classify-sub",
      text: l(
        "Назначение, проект и размещение по правилам хранилища.",
        "Review the purpose, project and destination under your vault rules.",
      ),
    });
    const grid = r.createDiv({ cls: "classify-grid" }),
      left = grid.createEl("section");
    this.pane = grid.createEl("section");
    this.output = r.createDiv();
    heading(left, "file-text", l("Материал", "Material"));
    const tabs = left.createDiv({ cls: "classify-actions" });
    button(tabs, "paste", l("Вставить текст", "Paste text"), () => {
      if (this.session.saved) {
        this.session.paste("");
        this.editing = false;
        this.message = "";
        this.render();
      }
      this.element.querySelector("textarea")?.focus();
    }).setAttribute("aria-pressed", String(!this.session.saved));
    button(tabs, "note", l("Выбрать заметку", "Choose note"), () =>
      this.pick(),
    ).setAttribute("aria-pressed", String(!!this.session.saved));
    if (this.session.captured)
      button(
        tabs,
        "selection",
        l("Выделение", "Selection"),
        () =>
          void this.act(async () => {
            await this.session.selectCapture();
            this.editing = false;
            this.option = undefined;
          }),
      );
    if (this.session.saved) {
      left.createEl("strong", {
        text:
          this.session.saved.path +
          (this.session.selection
            ? " · " +
              this.session.selection.from +
              "–" +
              this.session.selection.to
            : ""),
      });
      left.createEl("blockquote", { text: this.session.text });
    } else {
      const input = left.createEl("textarea", {
        attr: {
          "aria-label": l("Исходный текст", "Source text"),
          placeholder: l(
            "Вставьте идею, задачу или материал…",
            "Paste an idea, task or material…",
          ),
          "data-classify": "text",
        },
      });
      input.value = this.session.text;
      input.oninput = () => {
        this.attempt++;
        this.session.paste(input.value);
        this.editing = false;
        this.option = undefined;
        this.message = "";
        this.loading = false;
        count.setText(String(input.value.length) + " / 16 000");
        this.controls();
        this.output.empty();
        left.querySelector(".classify-context-list")?.remove();
      };
    }
    const count = left.createEl("small", {
      text: this.session.text.length + " / 16 000",
    });
    const cx = left.createDiv({ cls: "classify-context" });
    heading(cx, "link", l("Контекст", "Context"));
    cx.createEl("small", {
      text: l(
        "В запрос войдут только отмеченные фрагменты.",
        "Only checked excerpts will be sent.",
      ),
    });
    const actions = cx.createDiv({ cls: "classify-actions" });
    button(
      actions,
      "related",
      l("Найти связанные", "Find related"),
      () =>
        void this.act(async () => {
          const c = await this.session.prepareRelated();
          if (c) await this.consent(c, "related");
          if (!c && !this.session.candidates.length)
            this.message = l("Фрагменты не выбраны.", "No excerpts selected.");
        }),
    );
    button(actions, "fragment", l("Выбрать фрагмент", "Choose excerpt"), () =>
      this.pick(true),
    );
    const list = cx.createDiv({ cls: "classify-context-list" });
    this.session.candidates.forEach((c, i) => {
      const label = list.createEl("label"),
        box = label.createEl("input", { attr: { type: "checkbox" } });
      box.checked = c.selected;
      box.onchange = () => {
        this.session.chooseContext(i, box.checked);
        this.editing = false;
        this.option = undefined;
        this.render();
      };
      label.appendText(
        " " + c.path + " · L" + c.line + (c.heading ? " · " + c.heading : ""),
      );
      label.createEl("small", {
        text:
          (c.method === "manual"
            ? l("Ручной выбор", "Manual selection")
            : c.method === "local"
              ? l("Локальный индекс", "Local index")
              : l("Вектор запроса", "Query embedding")) +
          (c.score !== undefined ? " · cosine " + c.score.toFixed(3) : ""),
      });
      label.createEl("blockquote", { text: c.quote });
    });
    this.controls();
    this.route();
    const foot = r.createEl("footer");
    foot.createSpan({
      text: l(
        "Только предложение · файлы не изменяются",
        "Preview only · files stay unchanged",
      ),
    });
    if(this.apply && (this.session.proposal?.route.status==="resolved" || this.session.proposal?.route.reason==="same-source"))
      button(foot,"prepare-changes",l("Подготовить изменения","Prepare changes"),()=>{
        this.organizationDialog=new OrganizationModal(this.session.app,this.apply!,[sessionInput(this.session)],undefined,()=>this.element.isConnected);
        this.organizationDialog.open();
      });
    if (this.session.proposal?.route.status === "resolved")
      button(
        foot,
        "done",
        l("Готово", "Done"),
        () =>
          void this.act(async () => {
            await this.session.finish();
            this.back();
          }),
        true,
      );
  }
  private controls() {
    const p = this.pane;
    p.empty();
    const s = this.session;
    if (this.message)
      p.createEl("p", {
        cls: "classify-notice",
        text: this.message,
        attr: { role: "status" },
      });
    if (this.loading) {
      heading(p, "loader", l("Определяем назначение", "Classifying material"));
      p.createEl("p", {
        text: l(
          "Отмена остановит ожидание. Провайдер может тарифицировать отправленный запрос.",
          "Cancelling stops the wait. The provider may still charge for the request.",
        ),
      });
      button(p, "stop", l("Отменить", "Cancel"), () => {
        this.attempt++;
        s.cancel();
        this.loading = false;
        this.render();
      });
      return;
    }
    if (!this.editing || !s.readyCatalog) {
      const hero = p.createDiv({ cls: "classify-start" });
      setIcon(hero.createSpan(), "sparkles");
      hero.createEl("h3", {
        text: !s.registry.path
          ? l("Нет действующих маршрутов", "No active routes")
          : !s.configured
            ? l("Модель не настроена", "No model configured")
            : l("Определите назначение", "Classify this material"),
      });
      if (!s.registry.path) {
        button(
          hero,
          "connect",
          l("Подключить правила", "Connect rules"),
          this.rules,
        );
        return;
      }
      hero.createEl("p", {
        text: l(
          "Выберите тип, проект и название. Размещение рассчитывается локально.",
          "Choose a type, project and title. The route is calculated locally.",
        ),
      });
      button(
        hero,
        "analyze",
        l("Подготовить анализ", "Prepare analysis"),
        () =>
          void this.act(async () =>
            this.consent(await s.prepareClassification(), "analyze"),
          ),
        true,
      ).disabled = !s.configured || !s.text.trim() || s.text.length > 16000;
      button(
        hero,
        "manual",
        l("Выбрать вручную", "Choose manually"),
        () =>
          void this.act(async () => {
            await s.prepareCatalog();
            this.editing = true;
            this.option = undefined;
            this.fields = {
              typeId: "",
              projectId: null,
              title: s.saved?.file.basename ?? "",
            };
          }),
      ).disabled = !s.text.trim();
      return;
    }
    heading(
      p,
      "list-filter",
      l("Назначение материала", "Material classification"),
    );
    const result = s.result;
    if (result && result.status !== "classified")
      p.createEl("p", {
        cls: "classify-notice",
        text:
          result.status === "ambiguous"
            ? l(
                "Несколько назначений. Выберите вариант.",
                "Multiple purposes. Choose an option.",
              )
            : l(
                "Назначение не определено. Доступен ручной выбор.",
                "Unclassified. You can choose manually.",
              ),
      });
    const controls = p.createDiv({ cls: "classify-fields" });
    const edit = () => {
      this.option = undefined;
      s.clearRoute();
      this.output.empty();
      this.element.querySelector('[data-classify="done"]')?.remove();
      const basis = p.querySelector(".classify-basis-caption");
      basis?.setText(
        l(
          "Основания первоначального предложения",
          "Evidence for the original proposal",
        ),
      );
    };
    const select = (
      key: "typeId" | "projectId",
      label: string,
      values: [string, string][],
    ) => {
      const el = controls
        .createEl("label", { text: label })
        .createEl("select", { attr: { "data-classify": key } });
      for (const [v, name] of values)
        el.createEl("option", { value: v, text: name });
      el.value = this.fields[key] ?? "";
      el.onchange = () => {
        edit();
        if (key === "typeId") this.fields.typeId = el.value;
        else this.fields.projectId = el.value || null;
      };
    };
    select("typeId", l("Тип", "Type"), [
      ["", l("Выберите тип", "Choose type")],
      ...s.readyCatalog.types.map((t) => [t.id, t.label] as [string, string]),
    ]);
    select("projectId", l("Проект", "Project"), [
      ["", l("Без проекта", "No project")],
      ...s.readyCatalog.projects.map((id) => [id, id] as [string, string]),
    ]);
    const input = p
      .createEl("label", { text: l("Название заметки", "Note title") })
      .createEl("input", { attr: { type: "text", "data-classify": "title" } });
    input.value = this.fields.title;
    input.oninput = () => {
      edit();
      this.fields.title = input.value;
    };
    if (result) {
      const basis = this.option ?? result.primary;
      if (basis) {
        p.createEl("strong", {
          cls: "classify-basis-caption",
          text: this.option
            ? l("Почему такой тип", "Why this type")
            : l(
                "Основания первоначального предложения",
                "Evidence for the original proposal",
              ),
        });
        p.createEl("p", { text: l("Сверьте назначение с цитатой перед выбором маршрута.", "Check that the quote supports the classification before choosing a route.") });
        p.createEl("p", { text: basis.reason });
        for (const e of basis.evidence)
          p.createEl("blockquote", { text: e.quote });
        if (basis.contextIds.length)
          p.createEl("small", { text: basis.contextIds.join(", ") });
      }
      const opts = [
        ...(result.status === "ambiguous" && result.primary
          ? [result.primary]
          : []),
        ...result.alternatives,
      ];
      for (const o of opts) {
        const div = p.createDiv();
        button(
          div,
          "alternative",
          o.typeId + " · " + o.title,
          () => void this.act(() => this.useOption(o)),
        );
        div.createEl("blockquote", { text: o.evidence[0].quote });
      }
      for (const limitation of result.limitations)
        p.createEl("small", { text: limitation });
    }
    if (s.configured)
      button(
        p,
        "analyze",
        l("Подготовить анализ", "Prepare analysis"),
        () =>
          void this.act(async () =>
            this.consent(await s.prepareClassification(), "analyze"),
          ),
      );
    button(
      p,
      "calculate",
      l("Рассчитать маршрут", "Calculate route"),
      () =>
        void this.act(async () => {
          await s.resolveProposal(this.fields, this.option);
        }),
      true,
    );
  }
  private route() {
    const proposal = this.session.proposal;
    if (!proposal) return;
    const { route, registry } = proposal;
    const r = this.output.createEl("section", { cls: "classify-route" });
    heading(r, "route", l("Предлагаемое размещение", "Proposed destination"));
    const statuses = {
      resolved: l("Маршрут найден", "Route found"),
      unmatched: l("Маршрут не найден", "No matching route"),
      conflict: l("Правила дают разные назначения", "Conflicting routes"),
      blocked: l("Размещение заблокировано", "Destination blocked"),
      stale: l("Предложение устарело", "Proposal expired"),
    };
    r.createEl("strong", { text: statuses[route.status] });
    if (route.path) {
      const path = r.createDiv({ cls: "classify-path" });
      setIcon(path.createSpan(), "folder");
      path.createEl("strong", { text: route.path });
    }
    const dl = r.createEl("dl");
    row(dl, l("Тип", "Type"), proposal.fields.typeId);
    if (proposal.fields.projectId)
      row(dl, l("Проект", "Project"), proposal.fields.projectId);
    if (route.folder) row(dl, l("Папка", "Folder"), route.folder);
    if (route.suggestedInbox) row(dl, "Inbox", route.suggestedInbox);
    row(dl, l("Основание", "Reason"), routeReason(route.reason));
    row(dl, l("Правила", "Rules"), route.ruleIds.join(", ") || "—");
    row(
      dl,
      l("Источник правил", "Rules source"),
      registry.path + " · " + registry.sourceRevision,
    );
    for (const [k, v] of Object.entries(route.properties ?? {}))
      row(dl, k, JSON.stringify(v));
    if (route.tags?.length) row(dl, l("Теги", "Tags"), route.tags.join(", "));
    if (route.templatePath)
      row(dl, l("Шаблон", "Template"), route.templatePath);
    if(this.apply && route.status==="conflict")preferenceHint(r,this.apply,proposal.fields.typeId,proposal.fields.projectId,route.ruleIds);
    if (route.status === "conflict")
      for (const id of route.ruleIds)
        button(
          r,
          "choose-rule",
          id,
          () =>
            void this.act(async () => {
              await this.session.resolveProposal(this.fields, this.option, id);
            }),
        );
  }
}
