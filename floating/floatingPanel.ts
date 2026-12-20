import { View, setIcon, Notice, type App, type Modal, type WorkspaceLeaf } from "obsidian";
import { t, currentLanguage } from "../i18n";
import { captureEditorSource, currentFloatingTarget, type EditorSource } from "./editorSource";
import { actionCaption, floatingLayout, type Rect } from "./layout";

export interface FloatingPreferences { enabled: boolean; x: number; y: number }
export function floatingPreferences(value?: Partial<FloatingPreferences>): FloatingPreferences {
  const coordinate = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  return { enabled: value?.enabled === true, x: coordinate(value?.x), y: coordinate(value?.y) };
}
export type FloatingAction = "style" | "recall" | "tag" | "atomize" | "search";
interface Host {
  preferences(): FloatingPreferences;
  review?(file: EditorSource["file"]): void;
  save(value: FloatingPreferences): Promise<void>;
  launch(action: FloatingAction, source: EditorSource, origin: HTMLElement): Modal | undefined;
}
const actions: readonly [FloatingAction, string, string][] = [
  ["style", "sparkles", "Улучшить стиль"], ["recall", "layers", "@floating.cards"],
  ["tag", "tag", "@floating.tag"], ["atomize", "split", "@floating.atomize"], ["search", "search", "@floating.search"],
];

let panelSequence = 0;

/** One transient toolbar per owning document; no polling or vault IO. */
class DocumentPanel {
  readonly element: HTMLElement;
  private readonly grip: HTMLButtonElement;
  private readonly toggle: HTMLButtonElement;
  private readonly study: HTMLButtonElement;
  private readonly body: HTMLElement;
  private readonly context: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly more: HTMLButtonElement;
  private readonly resize: ResizeObserver;
  private readonly id = `veynrel-actions-${++panelSequence}`;
  private readonly menu: HTMLElement;
  private readonly controls: HTMLButtonElement[] = [];
  private described?: HTMLButtonElement;
  private source?: EditorSource;
  private leaf?: WorkspaceLeaf;
  private observed?: HTMLElement;
  private modal?: Modal;
  private alive = true;
  private expanded = false;
  private position: FloatingPreferences;
  private drag?: { id: number; x: number; y: number; left: number; top: number };
  private readonly cleanup: (() => void)[] = [];
  constructor(private readonly app: App, readonly document: Document, private readonly host: Host) {
    this.position = { ...host.preferences() };
    this.element = document.body.createDiv({ cls: "veynrel-floating" });
    this.grip = this.button(this.element, "grip-vertical", "@floating.move", "grip", () => {});
    this.toggle = this.button(this.element, "layout-grid", "@floating.expand", "toggle", () => this.expand(!this.expanded));
    this.toggle.setAttribute("aria-controls", this.id);
    this.body = this.element.createDiv({ cls: "veynrel-floating-body", attr: { id: this.id, role: "group", "aria-labelledby": this.id + "-hint" } });
    const caption = this.body.createDiv({ cls: "veynrel-floating-caption" });
    this.hint = caption.createDiv({ cls: "veynrel-floating-hint", attr: { id: this.id + "-hint", role: "tooltip" } });
    this.context = caption.createDiv({ cls: "veynrel-floating-context", attr: { id: this.id + "-context", role: "status" } });
    const scroll = this.body.createDiv({ cls: "veynrel-floating-scroll" });
    const toolbar = scroll.createDiv({ cls: "veynrel-floating-actions" });
    for (const [id, icon, label] of actions) {
      this.controls.push(this.button(toolbar, icon, label, id, () => this.launch(id)));
    }
    this.more = this.button(toolbar, "ellipsis", "@floating.more", "more", () => this.showMore(this.menu.hidden));
    this.menu = scroll.createDiv({ cls: "veynrel-floating-menu", attr: { id: this.id + "-more" } });
    this.more.setAttribute("aria-controls", this.menu.id);
    this.button(this.menu, "rotate-ccw", "@floating.reset", "reset", () => { this.reset(); this.showMore(false); });
    this.button(this.menu, "eye-off", "@floating.hide", "hide", () => { void host.save({ ...host.preferences(), enabled: false }); });
    // Keep the launcher centered on the dock and the first expanded action next in Tab order.
    this.study = this.button(this.element, "gallery-vertical-end", "@recall.reviewNote", "study", () => {
      const source = captureEditorSource(this.app, this.leaf, document, () => this.alive && host.preferences().enabled);
      if (!source || !currentFloatingTarget(source, this.leaf) || document.querySelector(".modal-container")) return;
      this.expand(false);
      host.review?.(source.file);
    });
    this.study.title = t("@recall.reviewNote");
    const on = <K extends keyof DocumentEventMap>(target: Document, type: K, callback: (e: DocumentEventMap[K]) => void) => {
      target.addEventListener(type, callback, true); this.cleanup.push(() => target.removeEventListener(type, callback, true));
    };
    on(document, "pointerdown", event => {
      if (this.element.contains(event.target as Node)) {
        if (!this.expanded && this.toggle.contains(event.target as Node)) this.capture();
        return;
      }
      if (this.expanded && !(event.target as Element).closest?.(".modal-container")) this.expand(false);
    });
    on(document, "pointercancel", () => { if (!this.expanded) this.source = undefined; });
    on(document, "selectionchange", () => this.validate());
    on(document, "focusin", event => {
      if (this.expanded && !this.element.contains(event.target as Node) && !document.querySelector(".modal-container")) this.expand(false);
    });
    this.grip.title = t("@floating.move");
    this.grip.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault(); const rect = this.element.getBoundingClientRect();
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      this.grip.setPointerCapture(event.pointerId); this.element.addClass("is-dragging");
    });
    this.grip.addEventListener("pointermove", event => {
      if (!this.drag || event.pointerId !== this.drag.id) return;
      this.place(this.drag.left + event.clientX - this.drag.x, this.drag.top + event.clientY - this.drag.y);
    });
    const end = (event: PointerEvent) => {
      if (!this.drag || event.pointerId !== this.drag.id) return;
      this.drag = undefined; this.element.removeClass("is-dragging");
      if (this.grip.hasPointerCapture(event.pointerId)) this.grip.releasePointerCapture(event.pointerId);
      this.persist();
    };
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const) this.grip.addEventListener(type, end);
    this.element.addEventListener("keydown", event => {
      if (this.expanded && event.key === "Escape") {
        event.stopPropagation(); event.preventDefault();
        if (!this.menu.hidden) this.showMore(false);
        else { this.expand(false); this.toggle.focus(); }
        return;
      }
      if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (event.target === this.grip && (arrows[event.key] || event.key === "Home")) {
        event.preventDefault(); if (event.key === "Home") this.reset();
        else { const rect = this.element.getBoundingClientRect(), step = event.shiftKey ? 40 : 10, [x, y] = arrows[event.key]; this.place(rect.left + x * step, rect.top + y * step); this.persist(); }
      } else if (this.expanded && arrows[event.key]) {
        event.preventDefault(); event.stopPropagation();
        const buttons = [this.toggle, ...Array.from(this.body.querySelectorAll<HTMLButtonElement>("button")).filter(b => b.offsetWidth)];
        const next = (buttons.indexOf(document.activeElement as HTMLButtonElement) + (event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length; buttons[next]?.focus();
      }
    });
    const win = document.defaultView!;
    win.addEventListener("resize", this.clamp); win.visualViewport?.addEventListener("resize", this.clamp);
    win.visualViewport?.addEventListener("scroll", this.clamp);
    this.cleanup.push(() => { win.visualViewport?.removeEventListener("scroll", this.clamp); win.removeEventListener("resize", this.clamp); win.visualViewport?.removeEventListener("resize", this.clamp); });
    const observer = new win.MutationObserver(() => {
      const blocked = !!document.querySelector(".modal-container");
      if (this.element.inert !== blocked) { this.element.inert = blocked; this.element.toggleClass("is-modal-blocked", blocked); }
    });
    observer.observe(document.body, { childList: true, subtree: true }); this.cleanup.push(() => observer.disconnect());
    this.resize = new win.ResizeObserver(this.clamp);
    this.resize.observe(this.element);
    this.cleanup.push(() => this.resize.disconnect());
    this.expand(false); this.updateLeaf(app.workspace.getActiveViewOfType(View)?.leaf);
  }
  private button(parent: HTMLElement, icon: string, label: string, id: string, run: () => void): HTMLButtonElement {
    const name = this.id + "-label-" + id;
    const button = parent.createEl("button", { cls: "clickable-icon", attr: { type: "button", "aria-labelledby": name, "data-floating": id } });
    setIcon(button.createSpan({ cls: "veynrel-floating-icon", attr: { "aria-hidden": "true" } }), icon);
    button.createSpan({ text: t(label), cls: "veynrel-floating-label", attr: { id: name } });
    button.addEventListener("click", () => {
      if (this.alive && !this.element.inert && (parent === this.element || this.expanded && !parent.hidden)) run();
    });
    if (parent !== this.element) {
      const describe = () => this.describe(button);
      button.addEventListener("pointerenter", describe);
      button.addEventListener("focus", describe);
      button.addEventListener("pointerleave", () => {
        if (this.described === button) this.describe(this.body.querySelector<HTMLButtonElement>("button:focus") ?? undefined);
      });
      button.addEventListener("blur", () => {
        if (this.described === button) this.describe(this.body.querySelector<HTMLButtonElement>("button:hover") ?? undefined);
      });
    }
    return button;
  }
  updateLeaf(leaf?: WorkspaceLeaf): void {
    if (leaf && leaf.view.containerEl.ownerDocument !== this.document) return;
    if (this.leaf !== leaf) {
      if (this.expanded) this.expand(false);
      this.source = undefined;
      this.leaf = leaf;
    }
    this.study.hidden = !this.host.review || leaf?.view.getViewType() !== "markdown";
    const container = leaf?.view.containerEl;
    if (container !== this.observed) {
      if (this.observed) this.resize.unobserve(this.observed);
      this.observed = container;
      if (container) this.resize.observe(container);
    }
    this.validate();
    this.clamp();
  }
  validate(): void {
    if (this.expanded && this.source && !currentFloatingTarget(this.source, this.leaf)) this.expand(false);
  }
  private capture(): void {
    this.source = captureEditorSource(this.app, this.leaf, this.document, () => this.alive && this.host.preferences().enabled);
  }
  private description(id?: string) {
    const source = this.source;
    const panel = id === "more" || id === "reset" || id === "hide";
    const saved = id === "tag" || id === "atomize";
    const file = panel || id === "search" ? undefined : source?.file;
    const scope = panel ? t("@floating.panel") : id === "search" ? t("@floating.index")
      : saved ? t("@floating.saved-file") : source ? t(source.selection ? "@floating.selection" : "@floating.whole") : "";
    const reason = panel ? undefined : !source ? t("@floating.no-source") : source.ranges.length !== 1 ? t("@floating.one-range")
      : !saved && id !== "search" && source.mode !== "source" ? t("@floating.read-mode") : undefined;
    return { file, scope, reason };
  }
  private describe(button?: HTMLButtonElement): void {
    if (!this.expanded || this.described === button) return;
    this.described = button;
    this.describeSource(button);
    if (this.body.dataset.layout !== "list") this.clamp();
  }
  private describeSource(button?: HTMLButtonElement): void {
    this.hint.setText(button?.querySelector(".veynrel-floating-label")?.textContent || t("@floating.title"));
    const { file, scope, reason } = this.description(button?.dataset.floating);
    this.context.empty();
    const line = this.context.createDiv({ cls: "veynrel-floating-scope" });
    if (file) line.createSpan({ text: file.name, cls: "veynrel-floating-file" }).title = file.path;
    line.createSpan({ text: (file ? " · " : "") + scope });
    if (reason) this.context.createDiv({ text: reason });
  }
  private launch(action: FloatingAction): void {
    const source = this.source;
    if (!this.expanded || !source || this.document.querySelector(".modal-container")) return;
    const active = this.app.workspace.getActiveViewOfType(View);
    if ((active?.containerEl.ownerDocument === this.document && active.leaf !== this.leaf) || !currentFloatingTarget(source, this.leaf)) { this.expand(false); return; }
    if (source.ranges.length !== 1 || (action === "style" || action === "recall") && source.mode !== "source") return;
    this.expand(false);
    try { this.modal = this.host.launch(action, source, this.toggle); }
    catch { new Notice(t("@tools.launch-failed")); }
  }
  private showMore(open: boolean): void {
    this.menu.hidden = !open;
    this.more.setAttribute("aria-expanded", String(open));
    this.clamp();
    (open ? this.menu.querySelector<HTMLElement>("button") : this.more)?.focus();
  }
  private expand(open: boolean): void {
    if (open) {
      if (this.document.querySelector(".modal-container")) return;
      if (!this.source) this.capture();
      if (this.source && !currentFloatingTarget(this.source, this.leaf)) { this.source = undefined; return; }
      this.describeSource();
      for (const button of Array.from(this.body.querySelectorAll("button"))) {
        const { file, scope, reason } = this.description(button.dataset.floating);
        button.setAttribute("aria-description", [file?.name, scope, reason].filter(Boolean).join(" · "));
        if (this.controls.includes(button)) button.setAttribute("aria-disabled", String(reason !== undefined));
      }
    } else this.source = undefined;
    this.described = undefined;
    this.expanded = open;
    this.body.inert = !open;
    this.body.hidden = !open;
    this.menu.hidden = true;
    this.more.setAttribute("aria-expanded", "false");
    this.element.toggleClass("is-expanded", open);
    this.toggle.setAttribute("aria-expanded", String(open));
    this.toggle.title = t(open ? "@floating.collapse" : "@floating.expand");
    this.toggle.querySelector(".veynrel-floating-label")!.setText(this.toggle.title);
    setIcon(this.toggle.querySelector<HTMLElement>(".veynrel-floating-icon")!, open ? "x" : "layout-grid");
    this.clamp();
    if (open) this.toggle.focus({ preventScroll: true });
  }
  private bounds(): Rect {
    const win = this.document.defaultView!, viewport = win.visualViewport;
    const root = this.document.querySelector(".workspace-split.mod-root") ?? this.document.querySelector(".workspace");
    const workspace = root?.getBoundingClientRect();
    const leaf = this.observed;
    const pane = leaf && root?.contains(leaf) && leaf.offsetWidth ? leaf.getBoundingClientRect() : undefined;
    const tabs = root?.querySelector(".workspace-tab-header-container")?.getBoundingClientRect();
    const status = this.document.querySelector(".status-bar")?.getBoundingClientRect();
    const left = Math.max(viewport?.offsetLeft ?? 0, workspace?.left ?? 0, pane?.left ?? 0) + 8;
    const top = Math.max(viewport?.offsetTop ?? 0, tabs?.bottom ?? workspace?.top ?? 0, pane?.top ?? 0) + 8;
    const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? win.innerWidth), workspace?.right ?? win.innerWidth, pane?.right ?? win.innerWidth) - 8;
    const bottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? win.innerHeight), workspace?.bottom ?? win.innerHeight, pane?.bottom ?? win.innerHeight, status?.height ? status.top : win.innerHeight) - 8;
    return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }
  private place(left?: number, top?: number): void {
    const b = this.bounds();
    const width = Math.max(0, b.width - this.element.offsetWidth), height = Math.max(0, b.height - this.element.offsetHeight);
    if (left !== undefined && top !== undefined) {
      if (width) this.position.x = Math.max(0, Math.min(1, (left - b.left) / width));
      if (height) this.position.y = Math.max(0, Math.min(1, (top - b.top) / height));
    }
    this.element.style.left = `${b.left + width * this.position.x}px`;
    this.element.style.top = `${b.top + height * this.position.y}px`;
    if (!this.expanded) return;
    const center = this.toggle.getBoundingClientRect();
    const nodes = [...this.controls, this.more];
    const dock = this.element.getBoundingClientRect();
    const layout = floatingLayout(b, dock, center, this.menu.hidden ? nodes.length : 0, center.width);
    this.body.dataset.layout = layout.mode;
    this.body.style.width = `${layout.panel.width}px`; this.body.style.maxHeight = `${layout.panel.height}px`;
    const panel = this.described && layout.mode !== "list"
      ? actionCaption(b, dock, layout, nodes.indexOf(this.described), this.body.getBoundingClientRect().height)
      : layout.panel;
    this.body.style.left = `${panel.left}px`; this.body.style.top = `${panel.top}px`;
    layout.buttons.forEach((rect, i) => {
      const style = nodes[i].style;
      style.setProperty("--node-x", `${rect.left}px`);
      style.setProperty("--node-y", `${rect.top}px`);
      style.setProperty("--from-x", `${center.left - rect.left}px`);
      style.setProperty("--from-y", `${center.top - rect.top}px`);
    });
  }
  private clamp = (): void => { if (this.alive) this.place(); };
  private persist(): void { void this.host.save({ ...this.host.preferences(), x: this.position.x, y: this.position.y }); }
  reset(): void { this.position = { ...this.position, x: 1, y: 1 }; this.clamp(); this.persist(); }
  dispose(): void { this.alive = false; this.modal?.close(); this.cleanup.forEach(f => f()); this.element.remove(); this.source = undefined; }
}

export class FloatingActions {
  private language = currentLanguage();
  private readonly panels = new Map<Document, DocumentPanel>();
  private readonly documents = new Set<Document>();
  private readonly cleanup: (() => void)[] = [];
  constructor(private readonly app: App, private readonly host: Host) {
    this.documents.add(document);
    app.workspace.iterateAllLeaves(leaf => { this.documents.add(leaf.view.containerEl.ownerDocument); });
    const validate = () => { for (const panel of this.panels.values()) panel.validate(); };
    const files = [app.vault.on("delete", validate), app.vault.on("rename", validate), app.vault.on("modify", validate)];
    this.cleanup.push(() => files.forEach(ref => app.vault.offref(ref)));
    const refs = [app.workspace.on("window-open", (_workspace, win) => { this.documents.add(win.document); this.refresh(); }),
      app.workspace.on("window-close", (_workspace, win) => { this.panels.get(win.document)?.dispose(); this.panels.delete(win.document); this.documents.delete(win.document); }),
      app.workspace.on("active-leaf-change", leaf => { for (const panel of this.panels.values()) panel.updateLeaf(leaf ?? undefined); }),
      app.workspace.on("file-open", () => { for (const panel of this.panels.values()) panel.updateLeaf(app.workspace.getActiveViewOfType(View)?.leaf); }),
      app.workspace.on("layout-change", () => { for (const panel of this.panels.values()) panel.updateLeaf(app.workspace.getActiveViewOfType(View)?.leaf); }),
      app.workspace.on("editor-change", validate)];
    this.cleanup.push(() => refs.forEach(ref => app.workspace.offref(ref))); this.refresh();
  }
  refresh(): void {
    if (this.language !== currentLanguage()) { for (const panel of this.panels.values()) panel.dispose(); this.panels.clear(); this.language = currentLanguage(); }
    for (const doc of this.documents) {
      if (!this.host.preferences().enabled || doc.defaultView?.closed) { this.panels.get(doc)?.dispose(); this.panels.delete(doc); }
      else if (!this.panels.has(doc)) this.panels.set(doc, new DocumentPanel(this.app, doc, this.host));
    }
  }
  reset(): void { for (const panel of this.panels.values()) panel.reset(); }
  dispose(): void { this.cleanup.forEach(f => f()); for (const panel of this.panels.values()) panel.dispose(); this.panels.clear(); this.documents.clear(); }
}
