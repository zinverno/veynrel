import { Modal, setIcon, type App } from "obsidian";
import { label as l, title } from "../instructions/catalog";
import {
  BatchCoordinator,
  recordedState,
  type Action,
  type Plan,
  type Selection,
  type State,
} from "./coordinator";
import { recallInsertion } from "../recallEditor";
import { digest, lastEvent, resultOf, type Job, type Phase } from "./ledger";

const word = (state: State) =>
  ({
    new: l("Не начато", "Not started"),
    repeat: l("Предыдущая попытка", "Previously attempted"),
    unknown: l("Исход неизвестен", "Unknown outcome"),
    done: l("Завершено", "Completed"),
    changed: l("Источник изменён", "Source changed"),
    apply: l("Результат сохранён", "Result retained"),
    import: l("Ожидает импорта", "Import pending"),
    verify: l("Проверить запись", "Verify write"),
  })[state];
const effect = (action: Action) =>
  ({
    new: l("Новый запрос", "New request"),
    repeat: l("Повторный запрос", "Repeated request"),
    import: l("Импорт Recall", "Recall import"),
    apply: l("Локальная запись", "Local write"),
    verify: l("Проверка записи", "Verify write"),
  })[action];
const runName = (op: Job["head"]["op"], supplement: boolean) =>
  supplement ? l("Дополнить карточки", "Supplement cards") : title(op);
const date = (v: number) => new Date(v).toLocaleString();
const retention = () =>
  l(
    "Результаты и резервные копии содержат текст заметок и хранятся локально.",
    "Results and backups contain note text and are retained locally.",
  );
const phaseName = (phase: Phase) =>
  ({
    interrupted: l("Попытка прервана локально", "Locally interrupted"),
    dispatch: l("Намерение отправить запрос", "Dispatch intent"),
    failed: l("Ошибка провайдера", "Provider failure"),
    incomplete: l("Неполный ответ", "Incomplete response"),
    unchanged: l("Без изменений", "Unchanged"),
    "no-new": l("Новых карточек нет", "No new cards"),
    prepared: l("Ответ сохранён", "Result retained"),
    write: l("Запись подготовлена", "Write intent"),
    saved: l("Markdown проверен", "Markdown verified"),
    success: l("Результат подтверждён", "Effects verified"),
  })[phase];
function button(
  parent: HTMLElement,
  text: string,
  fn: () => void,
  icon?: string,
  primary = false,
) {
  const b = parent.createEl("button", {
    cls: primary ? "mod-cta" : "",
    attr: { type: "button" },
  });
  if (icon) setIcon(b.createSpan(), icon);
  b.createSpan({ text });
  b.onclick = fn;
  return b;
}
function errorText(e: unknown) {
  const code = e instanceof Error ? e.message : "";
  if (code === "remote-unknown")
    return l(
      "Ответ не подтверждён. Провайдер мог списать оплату.",
      "Response unconfirmed. The provider may have charged for the attempt.",
    );
  if (code === "capacity")
    return l(
      "Достигнут предел размера или числа записей. Состав запуска сохранён.",
      "Size or record limit reached. The selection was preserved.",
    );
  if (code === "provider")
    return l(
      "Проверьте подключение и модель в настройках.",
      "Check the model connection in settings.",
    );
  if (code === "busy")
    return l(
      "Другой запуск ещё выполняется.",
      "Another batch is still running.",
    );
  if (code === "import")
    return l(
      "Markdown сохранён. Откройте запись для локального импорта Recall.",
      "Markdown is saved. Open the receipt to retry Recall import locally.",
    );
  if (code === "recipe" || code === "stale")
    return l(
      "Параметры изменились. Подготовьте новый запуск.",
      "Settings changed. Prepare a new run.",
    );
  if (["source", "editor", "scope", "card-limit"].includes(code))
    return l(
      "Проверьте путь, сохранённый текст, открытые редакторы и допустимый размер источника.",
      "Check the path, saved text, open editors and source size.",
    );
  if (code === "backup" || code === "ledger" || e instanceof SyntaxError)
    return l(
      "Журнал или резервная копия не прошли проверку. Данные сохранены для диагностики.",
      "Journal or backup verification failed. Evidence is retained for inspection.",
    );
  return l(
    "Операция остановлена. Проверьте источник и активную инструкцию.",
    "Operation stopped. Check the source and current instruction.",
  );
}

class BatchRunView {
  private screen: "history" | "detail" | "item" | "plan" | "consent" =
    "history";
  private job?: Job;
  private plan?: Plan;
  private chosenActions = new Map<number, Action>();
  private page = 0;
  private historyPosition = { page: 0, search: "", id: "" };
  private returnFile?: number;
  private filter = "";
  private search = "";
  private version = 0;
  private unsubscribe?: () => void;
  private unsubscribeDispose?: () => void;
  private timer?: number;
  private closed = false;
  constructor(
    private app: App,
    private titleEl: HTMLElement,
    private contentEl: HTMLElement,
    private close: () => void,
    private owner: BatchCoordinator,
    private picker: () => void,
    private startId?: string,
    prepared?: Plan,
  ) {
    if (prepared) {
      this.setPlan(prepared);
      this.screen = "consent";
    }
  }
  mount() {
    this.contentEl.addClass("veynrel-batch-surface");
    this.unsubscribeDispose = this.owner.onDispose(this.close);
    this.unsubscribe = this.owner.subscribe(() => {
      if (this.screen !== "detail" || this.timer !== undefined) return;
      this.timer = window.setTimeout(() => {
        this.timer = undefined;
        if (this.job) void this.detail(this.job.head.id, false);
      }, 120);
    });
    if (this.plan) this.consent();
    else if (this.startId) void this.detail(this.startId);
    else void this.history();
  }
  escape() {
    if (this.screen === "consent" && this.job) {
      this.planView();
      return;
    }
    if ((this.screen === "item" || this.screen === "plan") && this.job) {
      void this.detail(this.job.head.id, false);
      return;
    }
    this.close();
  }
  dispose() {
    this.closed = true;
    this.version++;
    window.clearTimeout(this.timer);
    this.unsubscribe?.();
    this.unsubscribeDispose?.();
  }
  private safe(fn: () => Promise<void>) {
    void fn().catch((e) => {
      if (!this.closed) this.message(e);
    });
  }
  private message(e: unknown) {
    this.contentEl.querySelector(".rb-error")?.remove();
    this.contentEl.createEl("p", {
      cls: "rb-error",
      text: errorText(e),
      attr: { role: "alert" },
    });
  }
  private frame(name: string, back?: () => void) {
    const doc = this.contentEl.ownerDocument,
      previous = doc.activeElement;
    const restore =
      this.contentEl.contains(previous) ||
      previous === doc.body ||
      previous === this.titleEl;
    this.contentEl.empty();
    this.titleEl.setText(name);
    this.titleEl.tabIndex = -1;
    if (restore) this.titleEl.focus({ preventScroll: true });
    if (back)
      button(this.contentEl, l("Назад", "Back"), back, "arrow-left").addClass(
        "rb-back",
      );
    return this.contentEl.createDiv({ cls: "rb-body" });
  }
  private label(job: Job) {
    return runName(job.head.op, job.head.supplement);
  }
  private pager(el: HTMLElement, count: number, render: () => void) {
    const n = Math.max(1, Math.ceil(count / 32));
    this.page = Math.min(this.page, n - 1);
    if (n === 1) return;
    const nav = el.createDiv({ cls: "rb-bar" });
    button(
      nav,
      l("Назад", "Previous"),
      () => {
        this.page--;
        render();
      },
      "chevron-left",
    ).disabled = this.page === 0;
    nav.createSpan({ text: this.page + 1 + " / " + n });
    button(
      nav,
      l("Далее", "Next"),
      () => {
        this.page++;
        render();
      },
      "chevron-right",
    ).disabled = this.page + 1 >= n;
  }
  private find(el: HTMLElement, fn: () => void) {
    const input = el.createEl("input", {
      type: "search",
      attr: {
        "aria-label": l("Поиск", "Search"),
        placeholder: l("Поиск", "Search"),
      },
    });
    input.value = this.search;
    input.oninput = () => {
      this.search = input.value;
      this.page = 0;
      fn();
    };
  }
  private async history(reset = true) {
    const v = ++this.version;
    this.screen = "history";
    if (reset) {
      this.page = this.historyPosition.page;
      this.search = this.historyPosition.search;
      this.job = undefined;
    }
    const b = this.frame(l("История запусков", "Run history"), this.close);
    button(
      b,
      l("Новый запуск", "New run"),
      () => {
        this.close();
        this.picker();
      },
      "plus",
      true,
    );
    try {
      const ids = (await this.owner.ledger.ids()).sort().reverse();
      if (this.closed || v !== this.version) return;
      if (!ids.length)
        b.createEl("p", {
          text: l("Сохранённых запусков пока нет.", "No saved runs yet."),
        });
      const filters = b.createDiv({ cls: "rb-bar" }),
        table = b.createDiv();
      let revision = 0;
      const render = async () => {
        const turn = ++revision;
        table.empty();
        const matches = !this.search
          ? ids
          : ids.filter((id) =>
              (id + " " + date(Number(id.slice(0, 13)))).includes(this.search),
            );
        const visible = matches.slice(this.page * 32, (this.page + 1) * 32);
        const entries = await Promise.all(
          visible.map(async (id) => {
            let name: string, detail: string;
            try {
              const h = await this.owner.ledger.header(id);
              name = runName(h.op, h.supplement);
              const status =
                this.owner.active?.id === id
                  ? l("Выполняется", "Running")
                  : h.done === h.files
                    ? word("done")
                    : h.stop
                      ? l("Приостановлен", "Stopped")
                      : l("Не завершён", "Unfinished");
              detail = [status, h.done + " / " + h.files, date(h.at)].join(
                " · ",
              );
            } catch {
              name = l("Ошибка журнала", "Damaged journal");
              detail = id;
            }
            return { id, name, detail };
          }),
        );
        if (this.closed || v !== this.version || revision !== turn) return;
        for (const { id, name, detail } of entries) {
          const row = table.createDiv({ cls: "rb-row" });
          row.createEl("strong", { text: name });
          row.createSpan({ text: detail });
          button(
            row,
            l("Открыть", "Open"),
            () => {
              this.historyPosition = {
                page: this.page,
                search: this.search,
                id,
              };
              void this.detail(id);
            },
            "chevron-right",
          ).dataset.batchJob = id;
        }
        this.pager(table, matches.length, () => void render());
      };
      this.find(filters, () => void render());
      await render();
      if (this.historyPosition.id && this.screen === "history") {
        table
          .querySelector<HTMLElement>(
            '[data-batch-job="' + this.historyPosition.id + '"]',
          )
          ?.focus();
      }
      b.createEl("small", {
        text: l(
          "Старые отчёты Batch остаются обычными Markdown-файлами.",
          "Earlier Batch reports remain ordinary Markdown files.",
        ),
      });
    } catch (e) {
      this.message(e);
    }
  }
  private async detail(id: string, reset = true) {
    const v = ++this.version;
    this.screen = "detail";
    if (reset) {
      this.page = 0;
      this.search = "";
      this.filter = "";
    }
    try {
      const job =
        (this.owner.active?.id === id && this.owner.active.job) ||
        (await this.owner.ledger.load(id));
      if (this.closed || v !== this.version) return;
      const states = job.rows.map((_, i) => recordedState(job, i));
      if (!this.owner.active && states.length <= 32) {
        for (let i = 0; i < states.length; i += 4) {
          const checked = await Promise.all(
            states
              .slice(i, i + 4)
              .map((_, k) => this.owner.inspect(job, i + k)),
          );
          if (this.closed || v !== this.version) return;
          checked.forEach((c) => {
            states[c.index] = c.state;
          });
        }
      }
      this.job = job;
      this.detailView(job, states);
      if (this.returnFile !== undefined) {
        this.contentEl
          .querySelector<HTMLElement>(
            '[data-batch-file="' + this.returnFile + '"]',
          )
          ?.focus({ preventScroll: true });
        this.returnFile = undefined;
      }
    } catch (e) {
      if (!this.closed && v === this.version) {
        this.frame(
          l("Ошибка журнала", "Journal error"),
          () => void this.history(),
        );
        this.message(e);
      }
    }
  }
  private detailView(job: Job, states: State[]) {
    const b = this.frame(this.label(job), () => void this.history()),
      h = job.head,
      r = job.manifest.recipe;
    const summary = b.createDiv({ cls: "rb-panel" }),
      bar = summary.createDiv({ cls: "rb-bar" });
    const groups = [
      [
        "done",
        l("Готово", "Completed"),
        states.filter((s) => s === "done").length,
      ],
      [
        "pending",
        l("Осталось", "Unfinished"),
        states.filter((s) => s === "new" || s === "repeat").length,
      ],
      [
        "local",
        l("Локальные действия", "Local actions"),
        states.filter((s) => ["import", "apply", "verify"].includes(s)).length,
      ],
      [
        "review",
        l("Требуют проверки", "Need review"),
        states.filter((s) => s === "changed" || s === "unknown").length,
      ],
    ] as const;
    const completed = groups[0][2];
    bar.createEl("h3", {
      text: l("Завершено", "Completed") + " " + completed + " / " + h.files,
    });
    const active =
      this.owner.active?.id === h.id ? this.owner.active : undefined;
    if (active) {
      button(
        bar,
        active.stopping
          ? l("Остановка…", "Stopping…")
          : l("Остановить после текущей заметки", "Stop after current note"),
        () => this.safe(() => this.owner.stop()),
        "pause",
      ).disabled = active.stopping;
      summary.createEl("small", {
        text: job.manifest.files[active.index ?? 0]?.path,
      });
    } else if (states.some((s) => ["new", "repeat", "import"].includes(s)))
      button(
        bar,
        l("Продолжить", "Continue"),
        () =>
          this.safe(async () => {
            this.setPlan(
              await this.owner.resume(
                h.id,
                undefined,
                states.some((s) => s === "new" || s === "repeat"),
              ),
            );
            this.planView();
          }),
        "play",
        true,
      );
    const progress = summary.createDiv({
      cls: "rb-progress",
      attr: {
        role: "progressbar",
        "aria-valuemin": "0",
        "aria-valuemax": String(h.files),
        "aria-valuenow": String(completed),
        "aria-label": l("Завершено", "Completed"),
        "aria-valuetext": groups
          .map(([, name, count]) => name + " " + count)
          .join(", "),
      },
    });
    const metrics = b.createDiv({ cls: "rb-metrics" });
    for (const [kind, name, count] of groups) {
      if (count) {
        const segment = progress.createSpan({ cls: "rb-progress-" + kind });
        segment.setCssProps({ "--rb-count": String(count) });
      }
      const cell = metrics.createDiv({ cls: "rb-panel" });
      cell.createEl("small", { text: name });
      cell.createEl("strong", { text: String(count) });
    }
    const grid = b.createDiv({ cls: "rb-grid" }),
      list = grid.createDiv({ cls: "rb-panel" }),
      aside = grid.createEl("aside", { cls: "rb-panel" });
    aside.createEl("h3", { text: l("Параметры запуска", "Run parameters") });
    for (const text of [
      r.provider + " · " + r.model,
      r.endpoint,
      r.source,
      l("Температура", "Temperature") + " · " + r.temperature,
      l("Лимит токенов", "Output token limit") + " · " + r.maxTokens,
      date(h.at),
      l("Намерений отправки", "Dispatch intents") + ": " + h.intents,
      l("Стоимость неизвестна", "Cost unknown"),
      retention(),
    ])
      aside.createEl("p", { text });
    button(
      aside,
      l("Сохранить отчёт", "Save report"),
      () =>
        this.safe(async () => {
          const verified = await this.owner.ledger.load(h.id);
          const lines = [
            this.label(verified),
            date(h.at),
            l("Завершено", "Completed") + " " + h.done + " / " + h.files,
            "",
            ...verified.manifest.files.map(
              (file, i) =>
                "- " +
                file.path +
                " — " +
                (lastEvent(verified.rows[i])
                  ? phaseName(lastEvent(verified.rows[i]).phase)
                  : word("new")),
            ),
          ];
          const report = await this.app.vault.create(
            "AI Batch Report " + Date.now() + ".md",
            lines.join("\n"),
          );
          await this.app.workspace.getLeaf().openFile(report);
        }),
      "file-down",
    );
    if (h.files === h.done && !active)
      button(
        aside,
        l("Очистить локальный журнал", "Remove local journal"),
        () => {
          const panel = this.frame(
            l("Очистка завершённого запуска", "Remove completed run"),
            () => void this.detail(h.id, false),
          );
          panel.createEl("p", {
            text: l(
              "Журнал и сохранённые ответы будут перемещены в корзину. Резервные копии заметок останутся в хранилище.",
              "The journal and retained results will move to trash. Note backups stay in the vault.",
            ),
          });
          panel.createEl("code", { text: h.id });
          button(
            panel,
            l("Переместить в корзину", "Move to trash"),
            () =>
              this.safe(async () => {
                await this.owner.removeCompleted(h.id);
                await this.history();
              }),
            "trash",
          );
        },
        "trash",
      );
    const controls = list.createDiv({ cls: "rb-bar" }),
      table = list.createDiv();
    const render = () => {
      table.empty();
      const found = job.manifest.files
        .map((file, i) => ({ file, i }))
        .filter(
          ({ file, i }) =>
            file.path.toLowerCase().includes(this.search.toLowerCase()) &&
            (!this.filter || states[i] === this.filter),
        );
      for (const { file, i } of found.slice(
        this.page * 32,
        (this.page + 1) * 32,
      )) {
        const row = table.createDiv({ cls: "rb-row" });
        row.createSpan({ text: file.path });
        row.createSpan({
          text:
            states[i] === "repeat" ||
            (states[i] === "done" &&
              ["no-new", "unchanged"].includes(lastEvent(job.rows[i])?.phase))
              ? phaseName(lastEvent(job.rows[i]).phase)
              : word(states[i]),
        });
        button(
          row,
          l("Детали", "Details"),
          () => this.safe(() => this.receipt(job, i)),
          "chevron-right",
        ).dataset.batchFile = String(i);
      }
      this.pager(table, found.length, render);
    };
    this.find(controls, render);
    const filter = controls.createEl("select", {
      attr: { "aria-label": l("Статус", "Status") },
    });
    for (const key of ["", ...new Set(states)])
      filter.createEl("option", {
        value: key,
        text: key ? word(key as State) : l("Все статусы", "All statuses"),
      });
    filter.value = this.filter;
    filter.onchange = () => {
      this.filter = filter.value;
      this.page = 0;
      render();
    };
    render();
    if (this.owner.error && this.owner.errorJob === h.id && !active)
      this.message(Error(this.owner.error));
  }
  private async receipt(job: Job, i: number) {
    const v = ++this.version;
    this.screen = "item";
    this.returnFile = i;
    const item = job.manifest.files[i],
      row = job.rows[i],
      b = this.frame(item.path, () => void this.detail(job.head.id, false));
    const c = await this.owner.inspect(job, i);
    if (this.closed || v !== this.version) return;
    const state = c.state;
    b.createEl("h3", { text: word(state) });
    const result = resultOf(row);
    for (const text of [
      l("Исходный SHA-256", "Original SHA-256") + " · " + item.before,
      l("Материал", "Material") + " · " + item.material,
      ...(c.observed
        ? [l("Текущий SHA-256", "Current SHA-256") + " · " + c.observed]
        : []),
      ...(result ? [l("Результат", "Output") + " · " + result.after] : []),
    ])
      b.createEl("small", { cls: "rb-digest", text });
    for (const a of row) {
      const p = b.createDiv({ cls: "rb-panel" });
      p.createEl("small", { text: a.id });
      for (const e of a.events)
        p.createDiv({
          text:
            date(e.at) +
            " · " +
            phaseName(e.phase) +
            (e.reason === "question-conflict"
              ? " · " +
                l(
                  "У вопроса уже есть другой ответ",
                  "Existing question has a different answer",
                )
              : ""),
        });
    }
    if (state === "apply") {
      let preview = await this.owner.ledger.payload(job, i);
      if (job.head.op === "recall") {
        const source = await this.owner.source.capture(
          item.path,
          await this.owner.source.template(),
          c.file,
        );
        if ((await digest(source.text)) !== item.before) throw Error("source");
        preview = recallInsertion(source.text, preview).text;
      }
      b.createEl("h4", {
        text:
          job.head.op === "recall"
            ? l("Сохранённая вставка", "Saved insertion")
            : l("Сохранённый текст", "Saved text"),
      });
      b.createEl("pre", { cls: "rb-preview", text: preview });
    }
    if (this.closed || v !== this.version) return;
    if (c.file)
      button(
        b,
        l("Открыть заметку", "Open note"),
        () =>
          this.safe(async () => {
            const f = this.owner.source.resolve(
              item.path,
              await this.owner.source.template(),
            );
            if (f === c.file) await this.app.workspace.getLeaf().openFile(f);
          }),
        "file-text",
      );
    if (state === "changed")
      b.createEl("p", {
        text: l(
          "Путь, содержимое, редактор или импорт расходятся с сохранённой записью. Нужна новая подготовка.",
          "Path, content, editor or import differs from the receipt. Prepare a new run.",
        ),
      });
    if (state === "unknown")
      b.createEl("p", {
        text: l(
          "Провайдер мог списать оплату. Сохранённый результат не подтверждён.",
          "The provider may have charged for this attempt. No retained result was confirmed.",
        ),
      });
    if (state === "unknown") {
      button(
        b,
        l(
          "Отметить локальную попытку прерванной",
          "Acknowledge local interruption",
        ),
        () =>
          this.safe(async () => {
            await this.owner.reconcileInterrupted(job.head.id, i);
            await this.detail(job.head.id, false);
          }),
        "list-checks",
      );
    }
    if (state === "changed") {
      button(
        b,
        l("Подготовить отдельный запуск", "Prepare a separate run"),
        () =>
          this.safe(async () => {
            const f = this.owner.source.resolve(
                item.path,
                await this.owner.source.template(),
              ),
              r = job.manifest.recipe;
            const prepared = await this.owner.prepare(
              [f],
              r.query,
              r.op,
              r.supplement,
            );
            this.job = undefined;
            this.setPlan(prepared);
            this.consent();
          }),
        "plus",
      );
      return;
    }
    if (state === "done") return;
    const action: Action = state === "unknown" ? "repeat" : state;
    const remote = action === "repeat" || action === "new";
    button(
      b,
      action === "import"
        ? l("Повторить импорт Recall", "Retry Recall import")
        : action === "apply"
          ? l("Применить сохранённый результат", "Apply saved result")
          : action === "repeat"
            ? l("Проверить для повторного запроса", "Review repeated request")
            : l("Подготовить действие", "Prepare action"),
      () =>
        this.safe(async () => {
          this.setPlan(
            await this.owner.resume(
              job.head.id,
              [i],
              remote,
              state === "unknown",
            ),
          );
          if (this.plan?.choices[0].state !== action) throw Error("source");
          this.chosenActions.set(i, action);
          this.consent();
        }),
      remote ? "list-checks" : "hard-drive",
      true,
    );
  }
  private setPlan(plan: Plan) {
    this.plan = plan;
    this.chosenActions.clear();
    this.page = 0;
    for (const c of plan.choices)
      if (c.state === "new" || c.state === "import")
        this.chosenActions.set(c.index, c.state);
  }
  private counts() {
    const all = [...this.chosenActions.values()];
    return (
      l("Новые запросы", "New requests") +
      " " +
      all.filter((a) => a === "new").length +
      " · " +
      l("Повторные", "Repeated") +
      " " +
      all.filter((a) => a === "repeat").length +
      " · " +
      l("Локально", "Local") +
      " " +
      all.filter((a) => ["import", "apply", "verify"].includes(a)).length
    );
  }
  private planView() {
    this.screen = "plan";
    const p = this.plan!,
      b = this.frame(
        this.job
          ? l("План продолжения", "Resume plan")
          : l("Выбор файлов", "Select files"),
        () => {
          if (this.job) void this.detail(p.manifest.id, false);
          else this.consent();
        },
      );
    const counts = b.createEl("h3", { text: this.counts() });
    if (this.job) {
      const completed = p.choices.filter(
        (choice) => choice.state === "done",
      ).length;
      const blocked = p.choices.filter(
        (choice) => choice.state === "changed" || choice.state === "unknown",
      ).length;
      b.createEl("small", {
        text:
          l("Завершены и исключены", "Completed and excluded") +
          " " +
          completed +
          " · " +
          l("Требуют проверки", "Need review") +
          " " +
          blocked,
      });
    }
    const render = () => {
      this.planView();
    };
    for (const c of p.choices.slice(this.page * 32, (this.page + 1) * 32)) {
      const row = b.createEl("label", { cls: "rb-row" });
      const check = row.createEl("input", { type: "checkbox" });
      check.checked = this.chosenActions.has(c.index);
      check.disabled = !["new", "repeat", "import"].includes(c.state);
      check.onchange = () => {
        if (check.checked) this.chosenActions.set(c.index, c.state as Action);
        else this.chosenActions.delete(c.index);
        counts.setText(this.counts());
        proceed.disabled = !this.chosenActions.size;
      };
      row.createSpan({ text: p.manifest.files[c.index].path });
      row.createSpan({ text: word(c.state) });
    }
    this.pager(b, p.choices.length, render);
    const proceed = button(
      b,
      l("Проверить и подтвердить", "Review and confirm"),
      () => {
        this.page = 0;
        this.consent();
      },
      "arrow-right",
      true,
    );
    proceed.disabled = !this.chosenActions.size;
  }
  private consent() {
    this.screen = "consent";
    const p = this.plan!,
      r = p.manifest.recipe,
      b = this.frame(runName(r.op, r.supplement), () => {
        if (this.job) this.planView();
        else {
          this.close();
          this.picker();
        }
      });
    b.createEl("h3", { text: l("Подтверждение запуска", "Confirm run") });
    if (!this.job && p.choices.length > 1)
      button(
        b,
        l("Выбрать файлы", "Choose files"),
        () => {
          this.page = 0;
          this.planView();
        },
        "list-checks",
      );
    b.createEl("p", { text: this.counts() });
    const chosen = [...this.chosenActions];
    const remote = chosen.some(([, a]) => a === "repeat" || a === "new");
    b.createEl("p", {
      text: remote
        ? [
            r.provider,
            r.model,
            r.endpoint,
            l("Инструкция", "Instruction") + " · " + r.source,
          ].join(" · ")
        : l(
            "Только локальные действия. Запросов к модели: 0.",
            "Local actions only. Model requests: 0.",
          ),
    });
    if (remote) {
      const preview = b.createEl("details");
      preview.createEl("summary", {
        text: l("Инструкция и задача", "Instruction and task"),
      });
      preview.createEl("pre", {
        cls: "rb-preview",
        text: [p.instruction, r.query].filter(Boolean).join("\n\n"),
      });
    }
    if (chosen.some(([, a]) => a === "repeat"))
      b.createEl("p", {
        cls: "rb-error",
        text: l(
          "Повторный запрос может быть оплачен снова.",
          "A repeated request may incur another charge.",
        ),
      });
    const list = b.createDiv({ cls: "rb-panel" });
    for (const [i, a] of chosen.slice(this.page * 32, (this.page + 1) * 32))
      list.createDiv({ text: p.manifest.files[i].path + " · " + effect(a) });
    this.pager(b, chosen.length, () => this.consent());
    b.createEl("small", {
      text:
        retention() +
        " " +
        l(
          "Закрытие окна оставит запущенную обработку активной.",
          "Closing the window leaves a running batch active.",
        ),
    });
    const row = b.createEl("label", { cls: "rb-bar" }),
      yes = row.createEl("input", { type: "checkbox" });
    row.createSpan({
      text: l(
        "Подтверждаю выбранные файлы и действия",
        "I confirm these files and actions",
      ),
    });
    const start = button(
      b,
      l("Выполнить", "Run selected actions"),
      () => {
        if (!yes.checked || start.disabled) return;
        start.disabled = true;
        const selected: Selection = chosen.map(([index, action]) => ({
          index,
          action,
        }));
        const done = this.owner.run(p, selected);
        this.screen = "detail";
        this.job = undefined;
        const waiting = this.frame(l("Запуск", "Starting"));
        waiting.createEl("p", {
          text: l("Сохранение журнала…", "Saving journal…"),
        });
        const show = () => {
          if (
            !this.closed &&
            !this.job &&
            this.screen === "detail" &&
            this.owner.active?.job
          )
            void this.detail(p.manifest.id, false);
        };
        const off = this.owner.subscribe(show);
        show();
        void done
          .then(
            () => {
              if (!this.closed) void this.detail(p.manifest.id, false);
            },
            (e) => {
              if (!this.closed) {
                if (this.job) void this.detail(p.manifest.id, false);
                this.message(e);
              }
            },
          )
          .finally(off);
      },
      "play",
      true,
    );
    start.disabled = true;
    yes.onchange = () => {
      start.disabled = !yes.checked;
    };
  }
}

export class BatchRunModal extends Modal {
  private view: BatchRunView;
  constructor(
    app: App,
    owner: BatchCoordinator,
    picker: () => void,
    id?: string,
    prepared?: Plan,
  ) {
    super(app);
    this.view = new BatchRunView(
      app,
      this.titleEl,
      this.contentEl,
      () => this.close(),
      owner,
      picker,
      id,
      prepared,
    );
  }
  onOpen() {
    this.modalEl.addClass("veynrel-batch-modal");
    this.scope.register([], "Escape", (ev) => {
      ev.preventDefault();
      this.view.escape();
      return false;
    });
    this.view.mount();
  }
  onClose() {
    this.view.dispose();
  }
}

export function mountBatchHistory(
  parent: HTMLElement,
  owner: BatchCoordinator,
  picker: () => void,
  back: () => void,
  id?: string,
) {
  const element = parent.createEl("section", {
    cls: "veynrel-batch-workspace",
  });
  const heading = element.createEl("h2", { attr: { tabindex: "-1" } }),
    body = element.createDiv();
  const view = new BatchRunView(
    owner.app,
    heading,
    body,
    back,
    owner,
    picker,
    id,
  );
  element.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      view.escape();
    }
  };
  view.mount();
  heading.focus();
  return {
    element,
    dispose: () => {
      view.dispose();
      element.remove();
    },
  };
}
