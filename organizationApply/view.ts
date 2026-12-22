import { Modal, type App } from "obsidian";
import { moveSummary, type MoveStep } from "./moveSummary";
import { countLabel, localLabel as l } from "../i18n";
import { renderPlanDiff } from "../consolidation/planDiffView";
import { assertIndependent, footprint, reads, type Input } from "./plan";
import type { HistoryRow, OrganizationApply, Review } from "./service";

const reasons: Record<string, [string, string]> = {
  rule: [
    "Выберите действующее правило в предложении.",
    "Choose an eligible rule in the proposal.",
  ],
  stale: [
    "Материал или правила изменились. Пересчитайте предложение.",
    "Material or rules changed. Recalculate the proposal.",
  ],
  collision: [
    "Назначение занято или имя неоднозначно. Измените заголовок в предложении.",
    "The name is occupied or ambiguous. Edit the proposal title.",
  ],
  links: [
    "Нельзя доказать сохранность всех ссылок при этом переходе.",
    "Link targets cannot all be preserved for this change.",
  ],
  coverage: [
    "Покрытие ссылок неполно. Проверьте кеш и связанные документы.",
    "Incomplete link coverage. Check the cache and dependent documents.",
  ],
  editor: [
    "Закройте редакторы затронутой заметки, включая отдельные окна.",
    "Close affected note editors, including popout windows.",
  ],
  yaml: [
    "Структура YAML требует ручной проверки.",
    "The YAML structure needs manual review.",
  ],
  template: [
    "Шаблон выходит за пределы локального оформления.",
    "This template exceeds the local formatting subset.",
  ],
  property: [
    "Существующее свойство конфликтует с правилом.",
    "An existing property conflicts with the rule.",
  ],
  recovery: [
    "Исход операции требует сверки в истории.",
    "Inspect the actual outcome in history.",
  ],
  storage: [
    "Проверьте журнал и резервные копии.",
    "Inspect the journal and backups.",
  ],
  "undo-conflict": [
    "Текущее состояние отличается от результата. Пользовательские изменения сохранены.",
    "The current state differs from the result. Later edits were preserved.",
  ],
  unchanged: [
    "Перемещение не требуется. Чтобы посмотреть правки, включите оформление.",
    "No move is needed. Select formatting to review changes.",
  ],
  protected: [
    "Путь защищён правилами хранилища.",
    "Vault rules protect this path.",
  ],
  limit: [
    "Проверьте размер материала и количество выбранных записей.",
    "Check the material size and number of selected items.",
  ],
  settings: [
    "Параметры ссылок изменились. Подготовьте новый план.",
    "Link settings changed. Prepare a new plan.",
  ],
  capacity: [
    "Лимит журнала достигнут. Откройте историю операций.",
    "The journal reached its capacity. Open operation history.",
  ],
  overlap: [
    "Выбранные планы затрагивают общие пути.",
    "Selected plans overlap.",
  ],
};
function message(e: unknown) {
  const key = e instanceof Error ? e.message : "";
  return reasons[key]
    ? l(...reasons[key])
    : l("Проверка остановлена", "Review stopped") + " · " + key;
}
function button(
  el: HTMLElement,
  key: string,
  label: string,
  fn: () => void,
  primary = false,
) {
  const b = el.createEl("button", {
    text: label,
    cls: primary ? "mod-cta" : "",
    attr: { type: "button", "data-org-apply": key },
  });
  b.onclick = event => {
    if (b.isConnected && !b.disabled && event.detail < 2) fn();
  };
  b.onkeydown = event => {
    if ((event.repeat || event.isComposing) && (event.key === "Enter" || event.key === " ")) event.preventDefault();
  };
  return b;
}
const names = {
  before: () => l("Файлы в исходном состоянии", "Files match the original"),
  after: () => l("Результат проверен", "Result verified"),
  mixed: () => l("Требуется восстановление", "Recovery required"),
  undone: () => l("Отменено", "Undone"),
  damaged: () => l("Журнал повреждён", "Journal damaged"),
  changed: () => l("Файлы изменились", "Files have changed"),
};
const operation = (t: Review) =>
  t.plan.action === "create"
    ? l("Создать заметку", "Create note")
    : t.plan.action === "move"
      ? l("Переместить", "Move")
      : t.plan.source.path === t.plan.destination
        ? l("Оформить", "Format in place")
        : l("Переместить и оформить", "Move and format");
type Item = {
  input: Input;
  review?: Review;
  error?: string;
  included: boolean;
};
export class OrganizationModal extends Modal {
  private items: Item[];
  private selected = 0;
  private quick = false;
  private stopWatching?: () => void;
  private format = false;
  private live = false;
  private stop = false;
  private generation = 0;
  private running = false;
  private completed = 0;
  private trigger?: HTMLElement;
  private failure = "";
  constructor(
    app: App,
    private service: OrganizationApply,
    inputs: Input[],
    private inverse?: string,
    private ownerCurrent: () => boolean = () => true,
    private refreshed: () => void = () => {},
    private history?: () => void,
  ) {
    super(app);
    this.items = inputs.map((input) => ({ input, included: true }));
    if (inverse)
      this.items = [
        {
          input: { label: "", read: () => Promise.reject(Error("undo")) },
          included: true,
        },
      ];
  }
  onOpen() {
    this.live = true;
    this.trigger = this.containerEl.doc.activeElement as HTMLElement;
    this.modalEl.addClass("veynrel-organization-apply");
    void this.prepare();
  }
  onClose() {
    this.live = false;
    this.stop = true;
    this.generation++;
    this.clear();
    this.contentEl.empty();
    this.refreshed();
    if (this.trigger?.isConnected) this.trigger.focus();
  }
  private clear() {
    this.stopWatching?.();
    for (const i of this.items)
      if (i.review) {
        this.service.discard(i.review);
        i.review = undefined;
      }
  }
  private current = () => this.live && this.ownerCurrent();
  private async prepare() {
    const n = ++this.generation;
    this.clear();
    this.failure = "";
    this.quick = false;
    this.contentEl.empty();
    this.contentEl.createEl("p", {
      text: l("Проверка файлов…", "Checking files…"),
      attr: { role: "status" },
    });
    for (const i of this.items) {
      try {
        i.error = undefined;
        i.review = this.inverse
          ? await this.service.undoReview(this.inverse, this.current)
          : await this.service.review(i.input, this.format, this.current);
      } catch (e) {
        i.error = message(e);
      }
      if (n !== this.generation || !this.current()) return;
    }
    this.draw();
  }
  private draw() {
    const root = this.contentEl;
    root.empty();
    this.modalEl.removeClass("oa-move");
    this.titleEl.setText(
      this.inverse
        ? l("Предпросмотр отмены", "Undo preview")
        : this.items.length > 1
          ? l("Пакетная проверка", "Review batch")
          : l("Предпросмотр изменений", "Preview changes"),
    );
    const item = this.items[this.selected],
      t = item.review;
    if (!this.inverse && this.items.length === 1 && t?.plan.action === "move") {
      this.quick = true;
      this.watchMove(t);
      this.move(this.items, "plan");
      return;
    }
    if (!this.inverse) this.formatOption(root.createDiv({ cls: "oa-controls" }));
    const grid = root.createDiv({
      cls: this.items.length > 1 ? "oa-batch" : "",
    });
    if (this.items.length > 1) {
      const list = grid.createDiv({ cls: "oa-rows" });
      for (const [j, i] of this.items.entries()) {
        const row = list.createDiv();
        const ck = row.createEl("input", {
          attr: { type: "checkbox", "aria-label": i.input.label },
        });
        ck.checked = i.included;
        ck.onchange = () => {
          i.included = ck.checked;
          this.draw();
        };
        button(row, "item", i.input.label, () => {
          this.selected = j;
          this.draw();
        });
        if (i.error) row.createEl("small", { text: i.error });
      }
    }
    const body = grid.createDiv({ cls: "oa-card" });
    if (t) {
      const p = t.plan,
        source = p.source.path || l("Копия текста", "Text copy");
      body.createEl("h3", {
        text: this.inverse
          ? l("Отменить действие", "Undo action") + " · " + operation(t)
          : operation(t),
      });
      const paths = body.createEl("dl", { cls: "oa-facts" });
      for (const [key, value] of [
        [l("Откуда", "From"), this.inverse ? p.destination : source],
        [
          l("Куда", "To"),
          this.inverse ? (t.trash?.path ?? source) : p.destination,
        ],
        [l("Правило", "Rule"), p.rules.join(", ")],
      ]) {
        paths.createEl("dt", { text: key });
        paths.createEl("dd", { text: value });
      }
      if (t.trash)
        body.createEl("p", {
          cls: "oa-path",
          text:
            l("Корзина хранилища", "Vault trash") +
            " · " +
            t.trash.path +
            (t.trash.createFolder
              ? l(" · будет создана .trash/", " · creates .trash/")
              : ""),
        });
      if (p.dependencies)
        body.createEl("p", {
          text: l(
            "Файлы записываются по очереди. При прерывании откройте историю и проверьте отмену.",
            "Files are written one at a time. If interrupted, review Undo in History.",
          ),
        });
      this.details(body, t, !!this.inverse);
    } else
      body.createEl("p", { text: item.error ?? "", attr: { role: "alert" } });
    const selected = this.items.filter((i) => i.included);
    let valid = selected.length > 0 && selected.every((i) => i.review);
    if (valid)
      try {
        assertIndependent(selected.map((i) => i.review!.plan));
      } catch (e) {
        valid = false;
        this.failure = message(e);
      }
    if (this.failure)
      root.createEl("p", { text: this.failure, attr: { role: "alert" } });
    root.createEl("small", {
      text: l(
        "Применение локальное. Запросов к модели — 0.",
        "Local operation. Model requests: 0.",
      ),
    });
    const foot = root.createDiv({ cls: "oa-footer" });
    button(foot, "back", l("Назад", "Back"), () => this.close());
    button(
      foot,
      "check",
      l("Перепроверить", "Recheck"),
      () => void this.prepare(),
    );
    button(
      foot,
      "review",
      this.inverse ? l("Проверить отмену", "Review undo") :
        selected.length === 1 && selected[0].review ? operation(selected[0].review) + "…" : l("К подтверждению", "Review confirmation"),
      () => this.confirm(selected),
      true,
    ).disabled = !valid;
  }
  private formatOption(tools: HTMLElement) {
    const label = tools.createEl("label");
    const input = label.createEl("input", {
      attr: { type: "checkbox", "data-org-apply": "format" },
    });
    input.checked = this.format;
    label.appendText(l("Оформить по правилу", "Format using rule"));
    input.onchange = () => {
      if (!input.isConnected || this.running) return;
      this.format = input.checked;
      void this.prepare();
    };
  }
  private details(host: HTMLElement, t: Review, inverse: boolean) {
    const p = t.plan;
    const changes = (p.dependencies ?? []).filter(d => !inverse || t.restore?.includes(d.path));
    const body = host.createDiv();
    let tab = 0;
    const render = () => {
      body.empty();
      const tabs = body.createDiv({ cls: "oa-controls" });
      [
        l("Изменения", "Changes"),
        l("Файлы", "Files"),
        l("Основания", "Evidence"),
      ].forEach((v, j) => {
        const b = button(tabs, "tab-" + j, v, () => {
          tab = j;
          render();
          this.contentEl
            .querySelector<HTMLButtonElement>(
              '[data-org-apply="tab-' + j + '"]',
            )
            ?.focus();
        });
        b.setAttr("aria-pressed", j === tab ? "true" : "false");
      });
      if (!tab) {
        const before = inverse ? p.after : p.source.content,
          after = t.trash ? p.after : inverse ? p.source.content : p.after;
        const show = (initial: string, final: string) => {
          if (initial === final)
            body.createEl("p", {
              text: l(
                "Markdown перемещаемой заметки сохранится побайтово.",
                "The moved note keeps its exact Markdown bytes.",
              ),
            });
          else {
            const details = body.createEl("details");
            details.createEl("summary", {
              text: l(
                "Исходный и итоговый Markdown",
                "Original and resulting Markdown",
              ),
            });
            details.ontoggle = () => {
              if (details.open && !details.querySelector("pre"))
                for (const [title, raw] of [
                  [l("До", "Before"), initial],
                  [l("После", "After"), final],
                ]) {
                  details.createEl("h4", { text: title });
                  details.createEl("pre", {
                    text: raw,
                    attr: { tabindex: "0", "aria-label": title },
                  });
                }
            };
            renderPlanDiff(body, initial, final);
          }
        };
        show(before, after);
        for (const d of changes) {
          body.createEl("h4", { text: d.path, cls: "oa-path" });
          show(
            inverse ? d.after : d.before,
            inverse ? d.before : d.after,
          );
        }
      } else if (tab === 1) {
        for (const path of [
          ...footprint(p),
          ...(t.trash ? [t.trash.path] : []),
        ])
          body.createEl("p", { text: path, cls: "oa-path" });
        body.createEl("p", {
          text: p.dependencies
            ? l("Файлов с правками ссылок", "Files with link changes") +
              " · " +
              changes.length
            : l(
                "Автоматических исправлений ссылок — 0. Вложения сохраняются.",
                "Automatic link edits: 0. Attachments are preserved.",
              ),
        });
        for (const path of p.links)
          body.createEl("small", {
            text: l("Цель без правок", "Unchanged target") + " · " + path,
          });
      } else {
        for (const [label, value] of [
          [l("Документ правил", "Rules document"), p.authority],
          [l("Правила", "Rules"), p.rules.join(", ")],
          [l("Шаблон", "Template"), p.template],
          [l("Контекст", "Context"), p.inputs.join(", ")],
          ["SHA-256", t.hash],
        ])
          if (value) {
            body.createEl("small", { text: label });
            body.createEl("p", { text: value, cls: "oa-path" });
          }
      }
    };
    render();
  }
  private preference(root: HTMLElement, p: Review["plan"]) {
    const label = root.createEl("label"),
      ck = label.createEl("input", {
        attr: { type: "checkbox", "data-org-apply": "opt-in" },
      });
    label.appendText(
      l("Предлагать правило", "Suggest rule") +
        " " +
        p.rules[0] +
        " · " +
        [p.type, p.project].filter(Boolean).join(" / "),
    );
    const save = button(
      root,
      "save-preference",
      l("Сохранить предпочтение", "Save preference"),
      () => {
        save.disabled = true;
        void this.service.preferences
          .change(p.type, p.project, p.rules[0])
          .then(() => save.setText(l("Сохранено", "Saved")))
          .catch((e) => {
            root.createEl("p", { text: message(e) });
            save.disabled = false;
          });
      },
    );
    save.disabled = true;
    ck.onchange = () => {
      save.disabled = !ck.checked;
    };
  }
  // Withdraw the visible consent on an observed edit. Apply still rebuilds and compares the entire plan.
  private watchMove(ticket: Review) {
    const { vault, workspace } = this.app;
    const paths = new Set([...footprint(ticket.plan), ...reads(ticket.plan)]);
    const invalidate = (file: { path: string }, old?: string) => {
      if (!this.live || this.running || this.items[0].review !== ticket ||
        !(paths.has(file.path) || (old && paths.has(old)))) return;
      this.clear();
      this.contentEl.empty();
      this.titleEl.setText(l("План устарел", "Plan expired"));
      const body = this.contentEl.createDiv({ cls: "oa-body" });
      body.createEl("p", { text: message(Error("stale")), attr: { role: "alert" } });
      const foot = this.contentEl.createDiv({ cls: "oa-footer" });
      button(foot, "close", l("Закрыть", "Close"), () => this.close()).focus();
      button(foot, "check", l("Перепроверить", "Recheck"), () => void this.prepare());
    };
    const refs = [vault.on("create", invalidate), vault.on("delete", invalidate),
      vault.on("modify", invalidate), vault.on("rename", invalidate)];
    const editor = workspace.on("editor-change", (_editor, info) => { if (info.file) invalidate(info.file); });
    this.stopWatching = () => {
      this.stopWatching = undefined;
      refs.forEach(ref => vault.offref(ref));
      workspace.offref(editor);
    };
  }
  private move(items: Item[], step: MoveStep, receipt?: string) {
    const t = items[0].review!;
    const p = t.plan;
    const root = this.contentEl;
    this.modalEl.addClass("oa-move");
    root.empty();
    this.titleEl.setText(step === "plan" ? l("Перенос заметки", "Move note")
      : step === "confirm" ? l("Подтвердите перенос", "Confirm move")
      : step === "undo" ? l("Заметка перенесена", "Note moved") : l("Перенос отменён", "Move undone"));
    const body = root.createDiv({ cls: "oa-body" });
    const count = moveSummary(body, t, step);
    const inverse = step === "undo" || step === "restored";
    const details = body.createEl("details");
    details.createEl("summary", { text: l("Markdown, файлы и основания", "Markdown, files and evidence") });
    details.ontoggle = () => {
      if (!details.open || details.querySelector(".oa-controls")) return;
      this.details(details, t, inverse);
      const source = details.createEl("details");
      source.createEl("summary", { text: l("Markdown заметки", "Note Markdown") });
      source.createEl("pre", { text: p.source.content, attr: { tabindex: "0" } });
    };
    if (step === "plan") {
      const options = body.createDiv({ cls: "oa-controls" });
      this.formatOption(options);
      button(options, "check", l("Перепроверить", "Recheck"), () => void this.prepare());
    }
    const notice = step === "confirm"
      ? l("Файлы будут записаны по очереди. Если запись прервётся, сверьте результат в истории.",
        "Files are written one at a time. If interrupted, check the result in History.")
      : step === "plan" ? l("Содержимое заметки сохранится. Перенос выполняется локально.", "The note content is preserved. The move is local.")
      : step === "undo" ? l("Отмена возможна, пока файлы совпадают с результатом.", "Undo requires all files to match the result.")
      : l("Исходное расположение и содержимое восстановлены.", "Original location and content restored.");
    body.createEl("p", { cls: "oa-notice", text: notice, attr: { role: "status" } });
    if (step === "undo") {
      const preference = body.createEl("details");
      preference.createEl("summary", { text: l("Предпочтение для правила", "Rule preference") });
      this.preference(preference, p);
    }
    const foot = root.createDiv({ cls: "oa-footer" });
    if (step === "confirm") {
      const back = button(foot, "back", l("Назад", "Back"), () => this.move(items, "plan"));
      button(foot, "apply", count ? l("Перенести и обновить ", "Move and update ") +
        countLabel(count, ["ссылку", "ссылки", "ссылок"], "link") : l("Перенести", "Move"),
      () => void this.execute(items), true);
      back.focus();
    } else {
      const close = button(foot, step === "plan" ? "back" : "close", l("Закрыть", "Close"), () => this.close(), step === "restored");
      if (step === "plan")
        button(foot, "review", l("К подтверждению", "Continue to confirmation"), () => this.move(items, "confirm"), true);
      if (step === "undo" && receipt) {
        button(foot, "undo", l("Отменить перенос", "Undo move"), () => {
          this.inverse = receipt;
          void this.execute(items);
        });
      }
      close.focus({ preventScroll: true });
    }
  }
  private confirm(items: Item[]) {
    const root = this.contentEl;
    root.empty();
    this.titleEl.setText(
      this.inverse
        ? l("Подтвердить отмену", "Confirm undo")
        : l("Подтвердить изменения", "Confirm changes"),
    );
    for (const { review: t } of items) {
      const p = t!.plan;
      root.createEl("p", {
        cls: "oa-path",
        text:
          operation(t!) +
          " · " +
          (this.inverse ? p.destination : p.source.path || "∅") +
          " → " +
          (this.inverse
            ? t!.trash?.path || p.source.path || "∅"
            : p.destination),
      });
      for (const d of p.dependencies ?? [])
        if (!this.inverse || t!.restore?.includes(d.path))
          root.createEl("p", {
            cls: "oa-path",
            text:
              l("Правка ссылок", "Edit links") +
              " · " +
              d.path +
              " (" +
              d.edits.length +
              ")",
          });
    }
    if (this.inverse && items[0].review?.trash)
      root.createEl("p", {
        cls: "oa-path",
        text:
          l("Перенести в локальную корзину", "Move to local vault trash") +
          " · " +
          items[0].review.trash.path +
          (items[0].review.trash.createFolder
            ? l(" · будет создана .trash/", " · creates .trash/")
            : ""),
      });
    for (const i of this.items.filter((i) => !i.included))
      root.createEl("small", {
        text: l("Исключено", "Excluded") + " · " + i.input.label,
      });
    root.createEl("p", {
      text: l(
        "Изменятся только перечисленные файлы. Отмена потребует совпадения результата.",
        "Only listed files will change. Undo requires a matching result.",
      ),
    });
    const foot = root.createDiv({ cls: "oa-footer" });
    const back = button(foot, "back", l("К плану", "Back to plan"), () => this.draw());
    const single = items.length === 1 ? items[0].review : undefined;
    button(
      foot,
      "apply",
      !this.inverse && single
        ? operation(single) + (single.plan.dependencies?.length ? l(" и обновить ссылки", " and update links") : "")
        : (this.inverse ? l("Отменить", "Undo") : l("Применить", "Apply")) + " · " + items.length,
      () => void this.execute(items),
      true,
    );
    back.focus();
  }
  private async execute(items: Item[]) {
    if (this.running || !this.current()) return;
    this.running = true;
    this.stopWatching?.();
    this.stop = false;
    this.completed = 0;
    let receipt: string | undefined;
    const root = this.contentEl;
    root.empty();
    this.titleEl.setText(l("Выполнение", "Applying changes"));
    const progress = root.createEl("progress", {
      attr: { max: String(items.length), value: "0" },
    });
    const status = root.createEl("p", { attr: { role: "status" } });
    const itemStates = items.map((i) => {
      const row = root.createDiv({ cls: "oa-progress-row" });
      row.createSpan({ text: i.review!.plan.destination, cls: "oa-path" });
      return row.createEl("small");
    });
    const showProgress = (done: number) => {
      progress.value = done;
      status.setText(
        l("Проверено", "Verified") + " · " + done + " / " + items.length,
      );
      itemStates.forEach((state, index) =>
        state.setText(
          index < done
            ? l("Проверено", "Verified")
            : index === done
              ? l("В работе", "In progress")
              : l("Не начато", "Not started"),
        ),
      );
    };
    showProgress(0);
    button(
      root,
      "stop",
      l("Остановить после текущей", "Stop after current"),
      () => {
        this.stop = true;
        status.setText(l("Остановка запрошена", "Stop requested"));
      },
    );
    try {
      if (this.inverse) {
        await this.service.undo(items[0].review!);
        this.completed = 1;
      } else
        await this.service.apply(
          items.map((i) => i.review!),
          () => this.stop,
          (n, id) => {
            receipt = id;
            this.completed = n;
            showProgress(n);
          },
        );
    } catch (e) {
      this.failure = message(e);
    }
    this.running = false;
    if (!this.live) return;
    if (this.quick || (!this.inverse && items.length === 1 && items[0].review?.plan.action === "move")) {
      if (!this.failure && this.completed === 1 && this.inverse) {
        this.move(items, "restored");
        return;
      }
      if (!this.failure && this.completed === 1 && receipt) {
        try {
          const ticket = await this.service.undoReview(receipt, this.current);
          if (!this.current()) { this.service.discard(ticket); return; }
          items[0].review = ticket;
          this.quick = true;
          this.move(items, "undo", receipt);
          return;
        } catch (e) {
          if (!this.live) return;
          this.failure = message(e);
        }
      }
      root.empty();
      this.modalEl.addClass("oa-move");
      this.titleEl.setText(this.inverse ? l("Отмена остановлена", "Undo stopped") :
        this.completed ? l("Отмена недоступна", "Undo unavailable") : l("Перенос не подтверждён", "Move not confirmed"));
      const body = root.createDiv({ cls: "oa-body" });
      body.createEl("p", { text: this.failure || message(Error("recovery")), attr: { role: "alert" } });
      body.createEl("p", { text: l("Не повторяйте запись. Сверьте файлы и историю операций.", "Do not repeat the write. Check the files and operation history.") });
      const foot = root.createDiv({ cls: "oa-footer" });
      button(foot, "close", l("Закрыть", "Close"), () => this.close()).focus();
      if (this.history) button(foot, "history", l("Открыть историю", "Open history"), () => { this.close(); this.history?.(); });
      return;
    }
    root.empty();
    this.titleEl.setText(
      this.inverse
        ? this.completed
          ? l("Отмена проверена", "Undo verified")
          : l("Отмена остановлена", "Undo stopped")
        : l("Результат применения", "Apply result"),
    );
    root.createEl("p", {
      attr: { role: "status" },
      text:
        l("Подтверждено", "Verified") +
        " · " +
        this.completed +
        " / " +
        items.length,
    });
    items.forEach((i, j) =>
      root.createEl("p", {
        cls: "oa-path",
        text:
          i.review!.plan.destination +
          " · " +
          (j < this.completed
            ? l("Проверено", "Verified")
            : j === this.completed && this.failure
              ? this.failure
              : l("Не начато", "Not started")),
      }),
    );
    if (this.inverse && this.failure) {
      const file = this.app.vault.getFileByPath(
        items[0].review!.plan.destination,
      );
      if (file)
        button(
          root,
          "open-current",
          l("Открыть изменённую заметку", "Open current note"),
          () => {
            this.close();
            void this.app.workspace.getLeaf().openFile(file);
          },
        );
    }
    if (!this.inverse && this.completed === 1 && items.length === 1) {
      const p = items[0].review!.plan;
      this.preference(root, p);
    }
    button(root, "close", l("Закрыть", "Close"), () => this.close());
  }
}
export function renderHistory(
  root: HTMLElement,
  service: OrganizationApply,
  row: HistoryRow,
  refresh: () => void,
) {
  const p = row.record?.plan;
  root.createEl("h3", {
    text: l("Организация", "Organization") + " · " + names[row.state](),
  });
  if (p) {
    root.createEl("small", {
      text:
        new Date(row.record!.createdAt).toLocaleString() +
        " · " +
        p.steps.length +
        " " +
        l("шаг(а)", "step(s)"),
    });
    root.createEl("p", {
      cls: "oa-path",
      text: (p.source.path || "∅") + " → " + p.destination,
    });
    const d = root.createEl("details");
    d.createEl("summary", {
      text: l("Файлы и контрольные суммы", "Files and checksums"),
    });
    for (const x of [row.id, ...Object.values(row.record!.hashes)])
      d.createEl("p", { text: x, cls: "oa-path" });
  }
  if (
    row.state === "mixed" ||
    row.state === "changed" ||
    row.state === "damaged"
  ) {
    root.createEl("p", {
      text: l(
        "Автоматический повтор отключён. Проверьте фактические файлы и резервную копию.",
        "No automatic replay. Inspect the live files and backup.",
      ),
      attr: { role: "status" },
    });
    for (const file of row.observed ?? []) {
      root.createEl("p", {
        cls: "oa-path",
        text: file.path + " · " + (file.hash ?? l("отсутствует", "absent")),
      });
      const note = service.app.vault.getFileByPath(file.path);
      if (note)
        button(
          root,
          "open-observed",
          l("Открыть файл", "Open file"),
          () => void service.app.workspace.getLeaf().openFile(note),
        );
    }
  }
  if (row.damaged || row.pending) {
    const details = root.createEl("details");
    details.createEl("summary", {
      text: l("Расположение журнала", "Journal location"),
    });
    details.createEl("p", {
      cls: "oa-path",
      text:
        service.journal.root +
        (/^[a-f0-9]{64}$/u.test(row.id) ? "/" + row.id : ""),
    });
  }
  if (
    row.record?.remaining.length &&
    row.state === "after" &&
    service.resumeInputs
  ) {
    const paths = row.record.remaining;
    root.createEl("p", {
      text:
        l("Оставшиеся в этом плане", "Remaining in this plan") +
        " · " +
        paths.join(", "),
    });
    button(
      root,
      "resume",
      l("Подготовить оставшиеся", "Review remaining"),
      () =>
        void service.resumeInputs!(paths)
          .then((inputs) => {
            if (inputs.length)
              new OrganizationModal(
                service.app,
                service,
                inputs,
                undefined,
                () => true,
                refresh,
              ).open();
            else
              root.createEl("p", {
                text: l(
                  "Доступных записей не осталось.",
                  "No remaining items available.",
                ),
              });
          })
          .catch((e) => root.createEl("p", { text: message(e) })),
    );
  }
  if (row.undo || row.state === "changed")
    button(root, "undo", l("Подготовить отмену", "Review undo"), () =>
      new OrganizationModal(
        service.app,
        service,
        [],
        row.id,
        () => true,
        refresh,
      ).open(),
    );
}
export function preferenceHint(
  el: HTMLElement,
  service: OrganizationApply,
  type: string,
  project: string | null,
  ids: string[],
) {
  button(
    el,
    "hint",
    l("Проверить сохранённое предпочтение", "Check saved preference"),
    () =>
      void (async () => {
        const pref = (await service.preferences.list()).find(
          (p) => p.type === type && p.project === project,
        );
        const ok =
          pref &&
          ids.includes(pref.rule) &&
          (await service.preferences.active(pref));
        el.createEl("p", {
          text: ok
            ? l("Ранее выбрано", "Previously selected") + " · " + pref.rule
            : l("Действующего предпочтения нет.", "No active preference."),
        });
      })().catch((e) => el.createEl("p", { text: message(e) })),
  );
}
export class PreferenceModal extends Modal {
  constructor(
    app: App,
    private service: OrganizationApply,
  ) {
    super(app);
  }
  onOpen() {
    void this.draw().catch((e) =>
      this.contentEl.createEl("p", { text: message(e) }),
    );
  }
  private async draw() {
    this.titleEl.setText(l("Предпочтения правил", "Rule preferences"));
    this.contentEl.empty();
    const prefs = this.service.preferences,
      rows = await prefs.list();
    if (!rows.length)
      this.contentEl.createEl("p", {
        text: l(
          "Сохранённых предпочтений пока нет.",
          "No preferences saved yet.",
        ),
      });
    for (const p of rows) {
      const row = this.contentEl.createDiv({ cls: "oa-card" });
      row.createEl("h3", {
        text: [p.type, p.project].filter(Boolean).join(" · "),
      });
      row.createEl("p", {
        text:
          p.rule +
          " · " +
          ((await prefs.active(p))
            ? l("Активно", "Active")
            : l("Неактивно", "Inactive")),
      });
      const sel = row.createEl("select", {
        attr: { "aria-label": l("Правило", "Rule") },
      });
      for (const r of prefs.eligible(p.type, p.project))
        sel.createEl("option", { value: r.id, text: r.id });
      sel.value = p.rule;
      const apply = (rule: string | null, on: boolean) =>
        void prefs
          .change(p.type, p.project, rule, on)
          .then(() => this.draw())
          .catch((e) => row.createEl("p", { text: message(e) }));
      button(row, "edit", l("Сохранить", "Save"), () => apply(sel.value, true));
      if (p.enabled)
        button(row, "disable", l("Отключить", "Disable"), () =>
          apply(p.rule, false),
        );
      button(
        row,
        "delete",
        l("Удалить предпочтение", "Delete preference"),
        () => apply(null, false),
      );
    }
  }
  onClose() {
    this.contentEl.empty();
  }
}
