import { RouterAiTransportError } from "../routerAiTransport";
import { ApiRequestError } from "../api";
import { OrganizationModal, preferenceHint } from "../organizationApply/view";
import { inboxInput } from "../organizationApply/plan";
import type { OrganizationApply } from "../organizationApply/service";
import { Modal, setIcon } from "obsidian";
import { currentLanguage, localLabel as l } from "../i18n";
import type {
  MaterialSession,
  ClassificationProposal,
} from "../classification/session";
import type { Fields } from "../classification/contract";
import { routeReason } from "../consolidation/routeReason";
import {
  groupOf,
  type Group,
  type InboxCoordinator,
  type Review,
  type Status,
} from "./coordinator";

const labels: Record<Status, [string, string]> = {
  new: ["Новая", "New"],
  preparing: ["Подготовка", "Preparing"],
  running: ["В работе", "Running"],
  ready: ["Предложение готово", "Proposal ready"],
  ambiguous: ["Выберите тип", "Choose a type"],
  unclassified: ["Назначение не определено", "Unclassified"],
  unmatched: ["Нет маршрута", "No route"],
  conflict: ["Конфликт правил", "Conflicting rules"],
  blocked: ["Маршрут заблокирован", "Route blocked"],
  failed: ["Запрос завершился ошибкой", "Request failed"],
  incomplete: ["Ответ неполный", "Incomplete response"],
  "not-sent": ["Запрос не отправлен", "Request not sent"],
  "unknown-dispatch": ["Исход неизвестен", "Outcome unknown"],
  stale: ["Требуется перепроверка", "Recheck required"],
  unsupported: ["Нужен текст", "Text needed"],
  deferred: ["Отложена", "Deferred"],
  organized: ["Оформлено","Organized"],
  orphan: ["Исходник отсутствует", "Source missing"],
};
const groups: Record<Group, [string, string]> = {
  all: ["Все", "All"],
  new: ["Новые", "New"],
  ready: ["Готовые", "Ready"],
  review: ["Требуют решения", "Needs review"],
  deferred: ["Отложенные", "Deferred"],
};
const label = (s: Status) => l(...labels[s]);
function button(
  el: HTMLElement,
  key: string,
  text: string,
  action: () => void,
  primary = false,
) {
  const b = el.createEl("button", {
    text,
    cls: primary ? "mod-cta" : "",
    attr: { type: "button", "data-inbox": key },
  });
  b.onclick = action;
  return b;
}
function checkbox(
  el: HTMLElement,
  text: string,
  on: boolean,
  change: (v: boolean) => void,
) {
  const lab = el.createEl("label", { cls: "inbox-checkbox" });
  const b = lab.createEl("input", {
    attr: { type: "checkbox", "aria-label": text },
  });
  b.checked = on;
  b.onchange = () => change(b.checked);
  return { lab, b };
}
function pair(root: HTMLElement, key: string, value: string) {
  root.createEl("dt", { text: key });
  root.createEl("dd", { text: value });
}
export class InboxView {
  readonly element: HTMLElement;
  private off: () => void;
  private selected = "";
  private checked = new Set<string>();
  private filter: Group = "all";
  private query = "";
  private page = 0;
  private session?: MaterialSession;
  private fields?: Fields;
  private option: number | null = null;
  private chosen: string | null = null;
  private revision = 0;
  private proposal?: ClassificationProposal;
  private message = "";
  private modal?: Modal;
  private closed = false;
  private action = 0;
  private working = false;
  private mobileDetail = false;
  private listScroll = 0;
  constructor(
    parent: HTMLElement,
    readonly owner: InboxCoordinator,
    private rules: () => void,
    private apply?: OrganizationApply,
  ) {
    this.element = parent.createDiv({ cls: "veynrel-material-inbox" });
    this.off = owner.subscribe(() => this.render());
    this.render();
    if (owner.state === "idle") void this.task(() => owner.refresh());
  }
  private async task(fn: () => Promise<unknown>) {
    if (this.closed || this.working) return;
    this.working = true;
    this.message = "";
    try {
      await fn();
    } catch (e) {
      if (!this.closed) {
        const code = e instanceof Error ? e.message : "";
        const errors: Record<string, [string, string]> = {
          stale: [
            "Данные изменились. Откройте запись заново.",
            "Data changed. Reopen the item.",
          ],
          provenance: [
            "Изменилась модель или инструкция. Проверьте прежнее предложение и выберите назначение заново.",
            "Model or instruction changed. Review the previous proposal and choose again.",
          ],
          model: [
            "Модель не настроена. Доступен ручной выбор.",
            "No model configured. Choose manually.",
          ],
          invalid: ["Ответ не прошёл проверку. Выберите назначение вручную.", "Validation failed. Choose the classification manually."],
          metadata: ["Метаданные ещё не готовы.", "Metadata is not ready yet."],
          index: [
            "Совместимый индекс ещё не готов.",
            "A compatible index is not ready.",
          ],
          limit: [
            "Проверьте размер материала, число записей и попыток.",
            "Check material, selection and attempt limits.",
          ],
          capacity: [
            "Достигнут лимит локальной истории.",
            "Local history limit reached.",
          ],
          unsupported: labels.unsupported,
          storage: [
            "Проверьте локальный журнал.",
            "Inspect the local history.",
          ],
          title: ["Введите допустимое название.", "Enter a valid title."],
          fields: [
            "Выберите тип и проект из списка.",
            "Choose a listed type and project.",
          ],
        };
        this.message = e instanceof ApiRequestError || e instanceof RouterAiTransportError ? e.message
          : e instanceof Error && e.name === "TimeoutError"
            ? l("Время ожидания истекло. Проверьте состояние или выберите вручную.", "Request timed out. Check the status or choose manually.")
            : l(
          ...(errors[code] ?? [
            "Операция остановлена. Проверьте статус записи.",
            "Operation stopped. Check the item status.",
          ]),
        );
      }
    } finally {
      this.working = false;
      if (!this.closed) this.render();
    }
  }
  private select(path: string) {
    this.action++;
    this.release();
    this.selected = path;
    this.revision = this.owner.store.records.get(path)?.revision ?? 0;
    this.message = "";
    this.mobileDetail = true;
    this.render();
    const back =
      this.element.querySelector<HTMLButtonElement>(".inbox-mobile-back");
    if (back?.offsetWidth) back.focus();
  }
  private release() {
    if (this.session) this.owner.release(this.session);
    this.session = undefined;
    this.proposal = undefined;
    this.fields = undefined;
    this.option = null;
    this.chosen = null;
  }
  private async load(edit = false) {
    const path = this.selected,
      seq = this.action;
    this.release();
    const s = this.owner.session((expired) => {
      if (!expired || this.closed) return;
      this.proposal = undefined;
      this.owner.notify();
    });
    this.session = s;
    const r = this.owner.store.records.get(path);
    this.revision = r?.revision ?? 0;
    if (!edit && (r?.result || r?.fields)) {
      await this.owner.restore(path, s);
      this.fields = r.fields ? { ...r.fields } : undefined;
      this.option = r.option;
      this.chosen = r.rule;
      this.proposal = await this.owner.recheck(path, this.revision);
    } else {
      await this.owner.source(path, s);
      await s.prepareCatalog();
      if (edit)
        this.fields = {
          typeId: "",
          projectId: null,
          title: this.owner.inventory.rows.get(path)?.name ?? "",
        };
    }
    if (seq !== this.action || this.closed) throw Error("stale");
  }
  private confirm(
    title: string,
    render: (root: HTMLElement, finish: () => void) => void,
  ) {
    return new Promise<boolean>((resolve) => {
      let yes = false;
      const finish = () => {
        this.modal = undefined;
        resolve(yes);
      };
      this.modal = new (class extends Modal {
        onOpen() {
          this.setTitle(title);
          this.modalEl.addClass("veynrel-inbox-dialog");
          render(this.contentEl, () => {
            yes = true;
            this.close();
          });
        }
        onClose() {
          finish();
          this.contentEl.empty();
        }
      })(this.owner.app);
      this.modal.open();
    });
  }
  private consent(items: Review["items"], embedding = false) {
    const repeats = items.filter((i) => i.retry).length;
    return this.confirm(
      embedding
        ? l("Найти связанные", "Find related notes")
        : l("Разобрать выбранные записи", "Classify selected items"),
      (root, finish) => {
        const dl = root.createEl("dl");
        pair(
          dl,
          l("Новые запросы", "New requests"),
          String(embedding ? 0 : items.length - repeats),
        );
        pair(dl, l("Повторные", "Repeated"), String(repeats));
        pair(
          dl,
          l("Векторные запросы", "Embedding requests"),
          String(embedding ? 1 : 0),
        );
        pair(dl, l("Получатель", "Recipient"), items[0].consent.recipient);
        pair(dl, l("Модель", "Model"), items[0].consent.model);
        pair(dl, l("Инструкция", "Instruction"), items[0].consent.instruction);
        pair(
          dl,
          l("Лимит", "Limit"),
          embedding
            ? l("2 000 кодовых точек", "2,000 code points")
            : String(items.length * 2048) +
                l(" токенов ответа", " output tokens"),
        );
        pair(dl, l("Стоимость", "Cost"), l("Неизвестна", "Unknown"));
        for (const i of items) {
          const d = root.createEl("details");
          d.createEl("summary", { text: i.path });
          d.createEl("small", {
            text:
              i.consent.recipient +
              " · " +
              i.consent.model +
              " · " +
              i.consent.instruction,
          });
          d.createEl("pre", { text: i.consent.payload });
        }
        if (repeats)
          root.createEl("p", {
            text: l(
              "Предыдущий запрос мог быть оплачен. Повтор может быть оплачен ещё раз.",
              "The previous request may have been billed. Repeating it may incur another charge.",
            ),
          });
        const text = l(
          "Подтверждаю отправку только выбранных материалов",
          "I approve sending only the selected materials",
        );
        let repeatAllowed = !repeats;
        if (repeats) {
          const label = l(
            "Разрешаю повторный запрос и возможную повторную оплату",
            "I approve the repeated request and possible duplicate charge",
          );
          const repeat = checkbox(root, label, false, (on) => {
            repeatAllowed = on;
            send.disabled = !on || !approval.checked;
          });
          repeat.b.setAttr("data-inbox", "repeat-approval");
          repeat.lab.appendText(label);
        }
        const { lab, b: approval } = checkbox(root, text, false, (on) => {
          send.disabled = !on || !repeatAllowed;
        });
        lab.appendText(text);
        const bar = root.createDiv({ cls: "modal-button-container" });
        button(bar, "cancel", l("Отмена", "Cancel"), () => this.modal?.close());
        const send = button(bar, "send", l("Отправить", "Send"), finish, true);
        send.disabled = true;
      },
    );
  }
  private async analyze(paths: string[], withContext = false) {
    const context = withContext ? this.session : undefined;
    const review = await this.owner.prepare(paths, context);
    if (context) this.session = undefined;
    try {
      if (this.closed || !(await this.consent(review.items))) return;
      await this.owner.run(review, true);
      for (const path of paths)
        if (this.owner.status(path) !== "new") this.checked.delete(path);
    } finally {
      this.owner.discard(review);
      this.revision =
        this.owner.store.records.get(this.selected)?.revision ?? 0;
      this.release();
    }
  }
  private prepareChanges(paths:string[]) {
    if(!this.apply || !paths.length || paths.length>20) return;
    this.modal=new OrganizationModal(this.owner.app,this.apply,paths.map(p=>inboxInput(this.owner,p)),undefined,()=>!this.closed,()=>{if(!this.closed)void this.task(()=>this.owner.refresh());});
    this.modal.open();
  }
  private runButton(
    el: HTMLElement,
    key: string,
    title: string,
    fn: () => Promise<unknown>,
    primary = false,
  ) {
    const b = button(el, key, title, () => void this.task(fn), primary);
    b.disabled = this.working || !!this.owner.progress;
    return b;
  }
  render() {
    const root = this.element,
      focus = root.doc.activeElement as HTMLInputElement | null;
    const focusKey =
      focus && root.contains(focus) ? focus.dataset.inbox : undefined;
    const focusPath = focus?.dataset.path;
    const selection = focus && (focusKey === "search" || focusKey === "title")
      ? { start: focus.selectionStart, end: focus.selectionEnd, direction: focus.selectionDirection }
      : null;
    this.listScroll =
      root.querySelector(".inbox-rows")?.scrollTop ?? this.listScroll;
    root.empty();
    root.toggleClass("inbox-detail-open", this.mobileDetail);
    const head = root.createDiv({ cls: "inbox-head" }),
      heading = head.createDiv();
    heading.createEl("h1", { text: l("Входящие", "Inbox") });
    if (this.owner.inventory.folder)
      heading.createEl("small", {
        text:
          this.owner.inventory.folder +
          " · " +
          l("из правил хранилища", "from vault rules"),
      });
    const actions = head.createDiv({ cls: "inbox-actions" });
    this.runButton(actions, "refresh", l("Обновить", "Refresh"), () =>
      this.owner.refresh(),
    );
    if (this.owner.state === "ready") {
      const b = this.runButton(
        actions,
        "batch",
        l("Разобрать выбранные", "Classify selected"),
        () => this.analyze([...this.checked]),
        true,
      );
      b.disabled ||= !this.checked.size;
      if(this.apply && this.checked.size){
        const paths=[...this.checked];
        if(paths.some(p=>this.owner.store.records.get(p)?.fields))
          button(actions,"prepare-batch",l("Подготовить выбранные","Prepare selected"),()=>this.prepareChanges(paths));
      }
      const remaining = this.owner.remaining();
      if (remaining.length && !this.owner.progress)
        this.runButton(
          actions,
          "resume",
          l("Продолжить", "Continue") + " · " + remaining.length,
          () => this.analyze(remaining),
        );
    }
    if (this.message)
      root.createDiv({
        cls: "inbox-notice",
        text: this.message,
        attr: { role: "alert" },
      });
    if (this.owner.state !== "ready") {
      const p = root.createDiv({ cls: "inbox-empty" });
      setIcon(
        p.createSpan(),
        this.owner.state === "storage-error" ? "shield-alert" : "inbox",
      );
      p.createEl("h2", {
        text:
          this.owner.state === "setup"
            ? l("Настройте папку входящих", "Set up your inbox folder")
            : this.owner.state === "storage-error"
              ? l("Журнал требует проверки", "History needs inspection")
              : l("Загрузка очереди…", "Loading inbox…"),
      });
      if (this.owner.state === "setup")
        button(
          p,
          "rules",
          l("Открыть правила", "Open vault rules"),
          this.rules,
          true,
        );
      if (this.owner.state === "storage-error")
        p.createEl("p", {
          text: l(
            "Проверьте доступ и контрольную сумму файлов в папке inbox плагина.",
            "Check access and the checksums in the plugin inbox folder.",
          ),
        });
      return;
    }
    const all = this.owner.paths(),
      counts = { all: all.length, new: 0, ready: 0, review: 0, deferred: 0 };
    const ids = new Map<string, number>();
    for (const path of all) {
      counts[groupOf(this.owner.status(path)) as Exclude<Group, "all">]++;
      const id = this.owner.inventory.rows.get(path)?.sourceId;
      if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
    }
    const metrics = root.createDiv({ cls: "inbox-metrics" });
    for (const g of ["all", "new", "ready", "review"] as const) {
      const b = button(metrics, "metric-" + g, "", () => {
        this.filter = g;
        this.page = 0;
        this.mobileDetail = false;
        this.render();
      });
      b.createEl("strong", { text: String(counts[g]) });
      b.createSpan({ text: l(...groups[g]) });
      b.setAttr("aria-pressed", String(this.filter === g));
    }
    const missing = [...this.owner.inventory.rows.values()].filter(
      (r) => !r.metadata,
    ).length;
    root.createEl("small", {
      cls: "inbox-note",
      text:
        l(
          "Предложения сохраняются локально. Исходники остаются на месте.",
          "Proposals are saved locally. Sources stay in place.",
        ) +
        (missing || this.owner.inventory.partial
          ? " · " +
            l("Частичный список", "Partial coverage") +
            " (" +
            missing +
            " " +
            l("без метаданных", "without metadata") +
            ")"
          : ""),
    });
    const run = this.owner.progress;
    if (run) {
      const bar = root.createDiv({
        cls: "inbox-progress",
        attr: { role: "status" },
      });
      bar.createSpan({ text: run.done + " / " + run.total + " · " + run.path });
      bar.createEl("progress", {
        attr: { value: String(run.done), max: String(run.total) },
      });
      button(
        bar,
        "stop",
        run.stop
          ? l("Останавливается…", "Stopping…")
          : l("Остановить после текущей", "Stop after current"),
        () => this.owner.stop(),
      ).disabled = run.stop;
    }
    if (!all.length) {
      root.createDiv({
        cls: "inbox-empty",
        text: l("Входящих пока нет", "Your inbox is empty"),
      });
      return;
    }
    const panes = root.createDiv({ cls: "inbox-panes" }),
      left = panes.createDiv({ cls: "inbox-list" }),
      right = panes.createDiv({ cls: "inbox-detail" });
    const query = left.createEl("input", {
      attr: {
        type: "search",
        "data-inbox": "search",
        "aria-label": l("Поиск по очереди", "Search inbox"),
        placeholder: l("Найти входящую запись…", "Find an incoming item…"),
      },
    });
    query.value = this.query;
    query.oninput = () => {
      this.query = query.value;
      this.page = 0;
      this.render();
    };
    const tabs = left.createDiv({ cls: "inbox-tabs" });
    for (const g of Object.keys(groups) as Group[]) {
      const b = button(
        tabs,
        "filter-" + g,
        l(...groups[g]) + " " + counts[g],
        () => {
          this.filter = g;
          this.page = 0;
          this.render();
        },
      );
      b.setAttr("aria-pressed", String(this.filter === g));
    }
    const q = this.query.trim().toLocaleLowerCase(),
      rows = all
        .filter(
          (p) =>
            (this.filter === "all" ||
              groupOf(this.owner.status(p)) === this.filter) &&
            (!q ||
              (p + " " + label(this.owner.status(p)))
                .toLocaleLowerCase()
                .includes(q)),
        )
        .sort(
          (a, b) =>
            (this.owner.inventory.rows.get(b)?.date ?? 0) -
              (this.owner.inventory.rows.get(a)?.date ?? 0) ||
            a.localeCompare(b),
        );
    this.page = Math.max(
      0,
      Math.min(this.page, Math.ceil(rows.length / 32) - 1),
    );
    const page = rows.slice(this.page * 32, (this.page + 1) * 32);
    const news = page.filter(
      (p) =>
        this.owner.status(p) === "new" &&
        this.owner.inventory.rows.get(p)?.metadata,
    );
    const pick = l("Выбрать новые на странице", "Select new on page");
    const { lab, b: selectPage } = checkbox(
      left,
      pick,
      !!news.length && news.every((p) => this.checked.has(p)),
      (on) => {
        for (const p of news) {
          if (on && this.checked.size < 20) this.checked.add(p);
          else if (!on) this.checked.delete(p);
        }
        this.render();
      },
    );
    selectPage.dataset.inbox = "select-page";
    lab.appendText(pick + " · " + this.checked.size + " / 20");
    const list = left.createDiv({ cls: "inbox-rows" });
    for (const path of page) {
      const row = this.owner.inventory.rows.get(path),
        state = this.owner.status(path),
        wrap = list.createDiv({ cls: "inbox-row" });
      wrap.toggleClass("is-selected", this.selected === path);
      const { b } = checkbox(wrap, path, this.checked.has(path), (on) => {
        if (on) this.checked.add(path);
        else this.checked.delete(path);
        this.render();
      });
      b.dataset.inbox = "select-row:" + path;
      b.disabled =
        !row?.metadata ||
        ["unsupported", "orphan", "deferred"].includes(state) ||
        (!b.checked && this.checked.size >= 20) ||
        !!run;
      const item = button(wrap, "item", row?.name ?? path, () =>
        this.select(path),
      );
      item.setAttr("data-path", path);
      item.setAttr("aria-pressed", String(path === this.selected));
      item.createEl("small", { text: path });
      const saved = this.owner.store.records.get(path);
      if (saved?.fields)
        item.createEl("small", {
          text: [saved.fields.typeId, saved.destination]
            .filter(Boolean)
            .join(" · "),
        });
      const stats = wrap.createDiv({ cls: "inbox-row-status" });
      stats.createSpan({ text: label(state) });
      if (row)
        stats.createEl("small", {
          text: new Date(row.date).toLocaleDateString(currentLanguage()),
          attr: { title: l("Изменено", "Modified") },
        });
    }
    const pager = left.createDiv({ cls: "inbox-pager" });
    button(pager, "prev", "‹", () => {
      this.page--;
      this.render();
    }).disabled = !this.page;
    pager.createSpan({
      text:
        (rows.length ? this.page * 32 + 1 : 0) +
        "–" +
        Math.min(rows.length, (this.page + 1) * 32) +
        " / " +
        rows.length,
    });
    button(pager, "next", "›", () => {
      this.page++;
      this.render();
    }).disabled = (this.page + 1) * 32 >= rows.length;
    list.scrollTop = this.listScroll;
    if (!this.selected && page.length) {
      this.selected = page[0];
      this.revision =
        this.owner.store.records.get(this.selected)?.revision ?? 0;
    }
    this.detail(right, ids);
    if (focusKey) {
      const el = focusPath
        ? Array.from(
            root.querySelectorAll<HTMLInputElement>("[data-path]"),
          ).find((b) => b.dataset.path === focusPath)
        : root.querySelector<HTMLInputElement>(
            '[data-inbox="' + CSS.escape(focusKey) + '"]',
          );
      el?.focus({ preventScroll: true });
      if (selection?.start != null && selection.end != null)
        el?.setSelectionRange(selection.start, selection.end, selection.direction ?? undefined);
    }
  }
  private detail(el: HTMLElement, ids: Map<string, number>) {
    const path = this.selected;
    if (!path) return;
    const row = this.owner.inventory.rows.get(path),
      r = this.owner.store.records.get(path),
      status = this.owner.status(path);
    const back = button(el, "list", l("← К списку", "← Back to list"), () => {
      this.mobileDetail = false;
      this.render();
      const b = Array.from(
        this.element.querySelectorAll<HTMLButtonElement>("[data-path]"),
      ).find((x) => x.dataset.path === path);
      b?.focus();
    });
    back.addClass("inbox-mobile-back");
    el.createEl("h2", { text: row?.name ?? path });
    el.createEl("small", { text: path });
    el.createDiv({ cls: "inbox-status", text: label(status) });
    if(this.apply && status!=="organized" && r?.fields && !r.deferred && row && !row.unsupported){
      button(el,"prepare-changes",l("Подготовить изменения","Prepare changes"),()=>this.prepareChanges([path]),true);
    }
    const info = el.createEl("dl");
    if (row) {
      pair(
        info,
        l("Изменено", "Modified"),
        new Date(row.date).toLocaleString(currentLanguage()),
      );
      for (const [k, v] of [
        [l("Заявленный источник", "Declared source"), row.source],
        [l("Заявленная дата", "Declared capture time"), row.captured],
        ["ID", row.sourceId],
        [l("Транскрипция", "Transcript of"), row.transcript],
        ["URL", row.url],
      ])
        if (v) pair(info, k!, v);
    }
    if (row?.sourceId && (ids.get(row.sourceId) ?? 0) > 1)
      el.createEl("p", {
        text: l(
          "Совпадает ID источника. Проверьте обе записи.",
          "Another item declares this source ID. Review both items.",
        ),
      });
    if (status === "unknown-dispatch")
      el.createEl("p", {
        text: l(
          "Отправка зарегистрирована, ответ не сохранён. Запрос мог быть оплачен.",
          "Dispatch was recorded, but no response was saved. The request may have been billed.",
        ),
      });
    if (row?.unsupported)
      el.createEl("p", {
        text: l(
          "Для классификации нужна заметка с текстом. Вложения не читаются.",
          "Choose a note containing text. Attachments are not read.",
        ),
      });
    if (this.session?.text)
      el.createEl("blockquote", { text: this.session.text.slice(0, 1200) });
    if (r?.fields && !this.fields)
      el.createEl("p", {
        text: [
          r.fields.typeId,
          r.fields.projectId,
          r.fields.title,
          r.destination,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    const actions = el.createDiv({ cls: "inbox-actions" });

    if (row && !row.unsupported && !r?.deferred) {
      this.runButton(
        actions,
        "preview",
        l("Проверить и открыть материал", "Review material"),
        () => this.load(),
      );
      this.runButton(
        actions,
        "manual",
        l("Выбрать вручную", "Choose manually"),
        () => this.load(true),
      );
      this.runButton(
        actions,
        "analyze",
        r?.attempts.length
          ? l("Повторить запрос…", "Request again…")
          : l("Разобрать с AI…", "Classify with AI…"),
        () => this.analyze([path], !!this.session?.saved),
        true,
      );
      if (r?.fields)
        this.runButton(
          actions,
          "recheck",
          l("Пересчитать локально", "Recalculate locally"),
          async () => {
            this.proposal = await this.owner.recheck(path, r.revision, true);
            this.revision = this.owner.store.records.get(path)!.revision;
          },
        );
    }
    if (row) {
      this.runButton(
        actions,
        "defer",
        r?.deferred ? l("Вернуть", "Restore") : l("Отложить", "Defer"),
        async () => {
          await this.owner.defer(path, !r?.deferred, r?.revision ?? 0);
          this.release();
          this.revision = this.owner.store.records.get(path)!.revision;
        },
      );
      button(actions, "open", l("Открыть файл", "Open file"), () => {
        const f = this.owner.app.vault.getFileByPath(path);
        if (f) void this.owner.app.workspace.getLeaf("tab").openFile(f);
      });
    }
    if (this.session?.saved && this.session.readyCatalog && !r?.deferred) {
      const s = this.session;
      this.runButton(
        actions,
        "related",
        l("Найти связанные", "Find related"),
        async () => {
          const c = await s.prepareRelated();
          if (c) {
            if (await this.consent([{ path, consent: c, retry: false }], true))
              await s.classifyAfterConsent(c);
            else s.cancel();
          }
        },
      );
      for (const [i, c] of s.candidates.entries()) {
        const { lab, b } = checkbox(el, c.path, c.selected, (v) => {
          s.chooseContext(i, v);
          this.render();
        });
        b.dataset.inbox = "select-context:" + c.path;
        lab.appendText(c.path + " · " + c.quote);
      }
      if (s.result) {
        el.createEl("p", { text: s.result.status === "unclassified"
          ? l("Выберите тип, проект и название вручную.", "Choose the type, project and title manually.")
          : l("Сверьте предложенный тип и проект с цитатами.", "Check the proposed type and project against the quotes.") });
        for (const [i, o] of [
          s.result.primary,
          ...s.result.alternatives,
        ].entries())
          if (o) {
            for (const e of o.evidence) el.createEl("blockquote", { text: e.quote });
            this.runButton(
              el,
              "alternative",
              o.typeId + " · " + o.title,
              async () => {
                this.option = i;
                this.chosen = null;
                this.fields = {
                  typeId: o.typeId,
                  projectId: o.projectId,
                  title: o.title,
                };
                this.proposal = await s.resolveProposal(this.fields, o);
              },
            );
          }
        s.result.limitations.forEach((v) => el.createEl("small", { text: v }));
      }
      if (this.fields) {
        const f = this.fields,
          form = el.createDiv({ cls: "inbox-form" }),
          catalog = s.readyCatalog!;
        const edit = () => {
          this.option = null;
          this.chosen = null;
          this.proposal = undefined;
        };
        const select = (
          key: "typeId" | "projectId",
          name: string,
          opts: { id: string; label: string }[],
        ) => {
          const lab = form.createEl("label", { text: name }),
            sel = lab.createEl("select", { attr: { "data-inbox": key } });
          sel.createEl("option", { value: "", text: "—" });
          for (const o of opts)
            sel.createEl("option", { value: o.id, text: o.label });
          sel.value = f[key] ?? "";
          sel.onchange = () => {
            edit();
            if (key === "typeId") f.typeId = sel.value;
            else f.projectId = sel.value || null;
            this.render();
          };
        };
        select("typeId", l("Тип", "Type"), catalog.types);
        select(
          "projectId",
          l("Проект", "Project"),
          catalog.projects.map((id) => ({ id, label: id })),
        );
        const input = form
          .createEl("label", { text: l("Название", "Title") })
          .createEl("input", { attr: { "data-inbox": "title" } });
        input.value = f.title;
        input.oninput = () => {
          edit();
          f.title = input.value;
          this.render();
        };
        this.runButton(
          form,
          "route",
          l("Рассчитать маршрут", "Calculate route"),
          async () => {
            this.proposal = await s.resolveProposal(
              f,
              this.option === null
                ? undefined
                : ([s.result?.primary, ...(s.result?.alternatives ?? [])][
                    this.option
                  ] ?? undefined),
              this.chosen ?? undefined,
            );
          },
        );
        this.runButton(
          form,
          "save",
          l("Сохранить предложение", "Save proposal"),
          async () => {
            this.proposal = await this.owner.save(
              path,
              s,
              f,
              this.option,
              this.chosen,
              this.revision,
            );
            this.revision = this.owner.store.records.get(path)!.revision;
            this.message = l(
              "Предложение сохранено локально.",
              "Proposal saved locally.",
            );
          },
          true,
        );
      }
    }
    if (this.proposal) {
      const p = this.proposal,
        route = p.route,
        dl = el.createEl("dl", { cls: "inbox-route" });
      pair(
        dl,
        l("Маршрут по правилам", "Route from rules"),
        route.path ?? routeReason(route.reason),
      );
      pair(dl, l("Правила", "Rules"), route.ruleIds.join(", ") || "—");
      if (route.templatePath)
        pair(dl, l("Шаблон", "Template"), route.templatePath);
      if (route.tags?.length)
        pair(dl, l("Теги", "Tags"), route.tags.join(", "));
      for (const [k, v] of Object.entries(route.properties ?? {}))
        pair(dl, k, String(v));
      if (p.basis) {
        el.createEl("p", { text: p.basis.reason });
        p.basis.evidence.forEach((e) =>
          el.createEl("blockquote", { text: e.quote }),
        );
      }
      if(this.apply && route.status==="conflict")preferenceHint(el,this.apply,p.fields.typeId,p.fields.projectId,route.ruleIds);
      if (route.status === "conflict" && this.session && this.fields)
        for (const id of route.ruleIds)
          this.runButton(el, "rule", id, async () => {
            this.chosen = id;
            const s = this.session!;
            this.proposal = await s.resolveProposal(
              this.fields!,
              this.option === null
                ? undefined
                : ([s.result?.primary, ...(s.result?.alternatives ?? [])][
                    this.option
                  ] ?? undefined),
              id,
            );
          });
    }
    if (r) {
      const history = el.createEl("details");
      history.createEl("summary", {
        text:
          l("Локальная история", "Local history") + " · " + r.attempts.length,
      });
      for (const a of r.attempts)
        history.createDiv({
          text:
            new Date(a.at).toLocaleString(currentLanguage()) + " · " + a.phase,
        });
      history.createEl("small", {
        text:
          l("Размер журнала", "History size") +
          " · " +
          this.owner.store.used +
          " B",
      });
      this.runButton(
        history,
        "forget",
        l("Очистить историю записи…", "Clear item history…"),
        async () => {
          if (
            await this.confirm(
              l(
                "Удалить локальную историю этой записи?",
                "Clear this item’s local history?",
              ),
              (p, yes) => {
                p.createEl("p", {
                  text: l(
                    "Будут удалены предложение и сведения о попытках. Исходник останется в хранилище.",
                    "The proposal and attempt history will be removed. The source stays in your vault.",
                  ),
                });
                button(p, "cancel", l("Отмена", "Cancel"), () =>
                  this.modal?.close(),
                );
                button(p, "confirm-clear", l("Очистить", "Clear"), yes);
              },
            )
          )
            await this.owner.forget(path, r.revision);
          this.release();
          this.revision = 0;
        },
      );
    }
  }
  dispose() {
    this.closed = true;
    this.action++;
    this.modal?.close();
    this.off();
    this.release();
    this.element.remove();
  }
}
