import { openHealthView, VEYNREL_HEALTH_VIEW_TYPE } from "../health/obsidian/openHealthView";
import type { VeynrelHealthView } from "../health/ui/VeynrelHealthView";
import { registryFor } from "../instructions/registry";
import { Modal, setIcon, type App } from "obsidian";
import { t } from "../i18n";
import { healthButton } from "../health/ui/renderHealthHome";
import { renderRecallAuthoring, recallAuthoringStatus } from "../health/ui/renderRecallAuthoring";
import type { RecallAuthoringAdapter, RecallSourceHandoff } from "../recallAuthoring";
import type { EditorSource } from "./editorSource";
import { validateLanguageModelSettings } from "../deep/product/validateLanguageModelSettings";
import { StyleSession } from "./styleSession";
import { sameLanguageModelConnection, type LanguageModelSettingsPort } from "../deep/product/languageModelSettingsPort";

export class StyleModal extends Modal {
  private live = false;
  private readonly session: StyleSession;
  constructor(app: App, source: EditorSource, settings: LanguageModelSettingsPort, private readonly origin: HTMLElement, private readonly setup: () => void) {
    super(app); this.session = new StyleSession(source, settings, undefined, () => this.render(), registryFor(app)?.ticket("style"));
  }
  onOpen(): void { this.live = true; this.modalEl.addClass("veynrel-floating-style"); this.render(); }
  private render(): void {
    if (!this.live) return;
    const s = this.session, source = s.source;
    this.titleEl.setText(t("Улучшить стиль")); this.contentEl.empty();
    this.contentEl.createEl("p", { text: `${source.path} · ${t(source.selection ? "@floating.selection" : "@floating.whole")}` });
    if (s.state === "consent" && validateLanguageModelSettings(s.settings)) {
      this.contentEl.createEl("p", { text: t("@floating.error.settings") });
      healthButton(this.contentEl, t("@recall.authoring.configure"), () => { this.close(); this.setup(); }, "float-settings");
      healthButton(this.contentEl, t("@health.cancel"), () => this.close(), "float-cancel");
    } else if (s.state === "consent") {
      this.contentEl.createEl("p", {text:s.instructionSource});
      const url = new URL(s.settings.baseUrl);
      this.contentEl.createEl("p", { text: `${s.settings.provider} · ${s.settings.model} · ${url.origin}${url.pathname}` });
      this.contentEl.createEl("p", { text: t("@floating.style-consent") });
      const material = this.contentEl.createEl("details"); material.createEl("summary", { text: t("@floating.original") });
      material.createEl("pre", { text: source.selection || source.original });
      const label = this.contentEl.createEl("label", { cls: "veynrel-floating-consent" });
      const consent = label.createEl("input", { type: "checkbox" }); label.createSpan({ text: t("@floating.consent") });
      const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
      healthButton(buttons, t("@health.cancel"), () => this.close(), "float-cancel");
      const generate = healthButton(buttons, t("@floating.draft"), () => {
        if (!consent.checked || s.state !== "consent") return;
        const pending = s.generate(); this.render(); void pending.then(() => this.render());
      }, "float-generate", true, true);
      consent.addEventListener("change", () => { generate.disabled = !consent.checked; });
    } else if (s.state === "generating") {
      this.contentEl.createEl("p", { text: t("@floating.generating"), attr: { role: "status" } });
      healthButton(this.contentEl, t("@health.cancel"), () => this.close(), "float-cancel");
    } else {
      if (s.draft !== undefined) {
        const grid = this.contentEl.createDiv({ cls: "veynrel-floating-preview" });
        for (const [title, text] of [["@floating.original", source.selection || source.original], ["@floating.proposed", s.draft]]) {
          const col = grid.createEl("section"); col.createEl("h3", { text: t(title) }); col.createEl("pre", { text });
        }
        this.contentEl.createEl("p", { text: t("@floating.meaning", { count: s.checks?.findings.length ?? 0 }) });
      }
      this.contentEl.createEl("p", { text: t(s.state === "applied" ? "@floating.applied" : s.state === "preview" ? "@floating.preview" : `@floating.error.${s.reason ?? "request"}`), attr: { role: "status", "data-style-state": s.state } });
      const buttons = this.contentEl.createDiv({ cls: "modal-button-container" });
      healthButton(buttons, t("@floating.close"), () => this.close(), "float-close");
      if (s.state === "preview") healthButton(buttons, t("@floating.apply"), () => { s.apply(); this.render(); }, "float-apply", false, true);
    }
    setIcon(this.titleEl.createSpan({ attr: { "aria-hidden": "true" } }), "sparkles");
  }
  onClose(): void { this.live = false; this.session.cancel(); queueMicrotask(() => { if (this.origin.isConnected) this.origin.focus(); }); }
}

export class FloatingRecallModal extends Modal {
  private live = false;
  private unsubscribe?: () => void;
  private unsubscribeSettings?: () => void;
  private handoff?: RecallSourceHandoff;
  constructor(app: App, private readonly source: EditorSource, private readonly author: RecallAuthoringAdapter,
    private readonly settings: LanguageModelSettingsPort, private readonly origin: HTMLElement, private readonly setup: () => void) { super(app); }
  onOpen(): void {
    this.live = true; this.modalEl.addClass("veynrel-floating-recall");
    const initial = this.settings.get();
    const matchesSettings = () => {
      const current = this.settings.get();
      return sameLanguageModelConnection(initial, current) &&
        initial.temperature === current.temperature && initial.topK === current.topK;
    };
    let settingsCurrent = true;
    this.unsubscribeSettings = this.settings.subscribe(() => {
      // A change and subsequent restoration still invalidates this consent.
      if (!matchesSettings()) settingsCurrent = false;
    });
    const handoff: RecallSourceHandoff = {
      ...this.source,
      current: () => this.handoff === handoff && settingsCurrent && matchesSettings() && this.source.current(),
    };
    this.handoff = handoff;
    this.author.requestCapturedGeneration(handoff);
    this.unsubscribe = this.author.subscribe(() => this.render());
    this.render();
  }
  private render(): void {
    if (!this.live) return;
    this.contentEl.empty(); this.titleEl.setText(t("@recall.authoring.title"));
    this.contentEl.createEl("p", { text: `${this.source.path} · ${t(this.source.selection ? "@floating.selection" : "@floating.whole")}` });
    const snapshot = this.author.getSnapshot();
    const handoff = this.handoff;
    const ownsSource = () => this.live && handoff !== undefined && this.author.ownsCapturedSource(handoff);
    if (snapshot.state === "confirming" ? ownsSource() : !snapshot.configured) renderRecallAuthoring(this.contentEl, snapshot, {
      configureOptions: options => { if (ownsSource()) this.author.configure(options); },
      openEditor:()=>{this.close();void openHealthView(this.app.workspace).then(()=>{(this.app.workspace.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE)[0]?.view as VeynrelHealthView)?.openInstructions(true);});},
      savePrompt: prompt => { if (ownsSource()) void this.author.savePrompt(prompt); },
      request: () => {}, generate: () => { if (ownsSource()) void this.author.generate(); }, cancel: () => this.close(), configure: () => { this.close(); this.setup(); },
    });
    if (snapshot.state === "idle") this.contentEl.createEl("p", { text: t(this.source.current() ? "@floating.error.settings" : "@floating.error.source"), attr: { role: "status" } });
    if (snapshot.state === "generating" && ownsSource()) healthButton(this.contentEl, t("@health.cancel"), () => this.close(), "float-cancel");
    else if (snapshot.state !== "confirming" || !ownsSource()) healthButton(this.contentEl, t("@floating.close"), () => this.close(), "float-close");
    const status = (ownsSource() || snapshot.state === "generating" || snapshot.state === "reviewing" || snapshot.state === "ingesting") && recallAuthoringStatus(snapshot);
    if (status) this.contentEl.createEl("p", { text: status, attr: { role: "status" } });
  }
  onClose(): void {
    this.live = false;
    this.unsubscribe?.();
    this.unsubscribeSettings?.();
    if (this.handoff && this.author.ownsCapturedSource(this.handoff)) this.author.cancelConfirmation();
    this.handoff = undefined;
    queueMicrotask(() => { if (this.origin.isConnected) this.origin.focus(); });
  }
}
