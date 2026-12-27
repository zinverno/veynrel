import { renderExam } from "./renderExam";
import { SemanticScenarioView } from "../workbench/semanticScenarioView";
import type { SemanticEntry, SemanticIntent } from "../workbench/semanticEntry";
import { renderOverview } from "./renderOverview";
import { renderSearchEntry } from "./renderSearchEntry";
import { renderHealthMetric } from "./renderHealthInsights";
import { renderCheckSummary } from "./renderCheckSummary";
import { Notice } from "obsidian";
import { FindingPairModal } from "./findingPairModal";
import { ReviewListView } from "../workbench/reviewListView";
import { WorkbenchView } from "../workbench/workbenchView";
import type { WorkbenchData, PairReviewPort } from "../workbench/workbenchData";
import type { SemanticMapScope } from "../semanticGlobalMapPort";
import { includesScope } from "../workspace/vaultScope";
import { VaultScopeIndex } from "../workspace/vaultScope";
import { renderWorkspaceShell } from "../workspace/renderWorkspaceShell";
import { renderScopeNotes, workspaceHeading, scopeName } from "../workspace/renderWorkspaceHome";
import type { ConnectionComparisonPort } from "../connectionComparisonPort";
import { renderConnectionComparison, newConnectionComparisonViewState, connectionComparisonStatus } from "../connections/renderConnectionComparison";
import { syncConnectionComparison } from "../connections/connectionComparisonViewState";
import type { SemanticGlobalMapPort } from "../semanticGlobalMapPort";
import { renderSemanticGlobalMap, globalSemanticMapStatus } from "./renderSemanticGlobalMap";
import { newSemanticGlobalMapViewState } from "./renderSemanticGlobalMapGraph";
import { ItemView } from "obsidian";
import type { WorkspaceLeaf } from "obsidian";
import { t, currentLanguage, localLabel } from "../../i18n";
import type { HealthPluginController } from "../obsidian/healthPluginController";
import { VEYNREL_HEALTH_VIEW_TYPE } from "../obsidian/openHealthView";
import { openHealthNote, openHealthNotePair, resolveHealthNote } from "../obsidian/openHealthNote";
import { healthHomeViewModel, healthRecoveryScope } from "./healthHomeViewModel";
import { healthButton, healthDetails, renderHealthCard, renderHealthHome, renderHealthProfile } from "./renderHealthHome";
import { HealthRecoveryModal } from "./healthRecoveryModal";
import { healthOnboardingViewModel } from "./healthOnboardingViewModel";
import { renderHealthOnboarding } from "./renderHealthOnboarding";
import type { HealthPreferences } from "../preferences";
import type { VaultProfile } from "../domain/profile";
import { findingsInboxViewModel, findingsRoute, snoozeDeadline } from "./findingsInboxViewModel";
import type { FindingsRoute, VeynrelHealthRoute } from "./findingsInboxViewModel";
import { renderFindingsInbox } from "./renderFindingsInbox";
import type { SemanticIntelligencePort } from "../semanticIntelligencePort";
import { renderSemanticIntelligence } from "./renderSemanticIntelligence";
import type { SemanticSetupState } from "./renderSemanticIntelligence";
import { semanticIntelligenceViewModel, semanticSetupError } from "./semanticIntelligenceViewModel";
import { discoverViewModel } from "./discoverViewModel";
import type { DiscoverAction } from "./discoverViewModel";
import { renderDiscover } from "./renderDiscover";
import type { RecallProductPort } from "../../recall/product/types";
import { recallViewModel } from "./recallViewModel";
import { renderMemory } from "./renderMemory";
import { renderRecallLibrary } from "./renderRecallLibrary";
import { renderRecall } from "./renderRecall";
import type { RecallAuthoringPort } from "../../recall/product/recallAuthoringPort";
import { recallAuthoringStatus, renderRecallAuthoring } from "./renderRecallAuthoring";
import type { DeepIntelligencePort } from "../deepIntelligencePort";
import type { DeepKnowledgeConsent } from "../deepHealthAnalysisPort";
import { renderDeepIntelligence } from "./renderDeepIntelligence";
import type { DeepSetupState } from "./renderDeepIntelligence";
import { canCheckKnowledge, deepIntelligenceViewModel, deepSetupError, knowledgeScanStatus, knowledgeElapsed } from "./deepIntelligenceViewModel";

import type { ConnectPort, ConnectResult, ConnectSyncConfirmation } from "../connectPort";
import { renderConnect } from "./renderConnect";
import type { ConnectSetupState } from "./renderConnect";
import { connectResultMessage, connectViewModel } from "./connectViewModel";
import type { VeynrelToolsPort, VeynrelToolAction } from "../toolsPort";
import { toolsViewModel } from "./toolsViewModel";
import { renderTools, type ToolsState } from "./renderTools";
import { renderActionPanel } from "./renderActionPanel";
import { renderProcessing, type ProcessingClusters } from "./renderProcessing";
import { settingsViewModel } from "./settingsViewModel";
import type { ProductSettingsAction } from "./settingsViewModel";
import { renderProductSettings } from "./renderProductSettings";
import type { VaultTopologyPort } from "../topology/types";
import { renderTopology } from "../topology/renderTopology";
import { newTopologyViewState } from "../topology/renderTopologyMap";
import { topologyStatus } from "../topology/topologyPresentation";

import type { SemanticNeighborhoodPort } from "../semanticNeighborhoodPort";
import { renderSemanticNeighborhood, neighborhoodStatus } from "./renderSemanticNeighborhood";
import type { SemanticNeighborhoodViewState } from "./renderSemanticNeighborhood";

import { PortraitView } from "../portrait/portraitView";

export class VeynrelHealthView extends ItemView {
  // One transient review surface per plugin owner, including duplicated workspace tabs.
  private static readonly recallViews = new WeakMap<RecallProductPort, VeynrelHealthView>();
  private unsubscribe?: () => void;
  private unsubscribeSemantic?: () => void;
  private unsubscribeDeep?: () => void;
  private unsubscribeAuthoring?: () => void;
  private unsubscribeConnect?: () => void;
  private comparisonView = newConnectionComparisonViewState();
  private unsubscribeComparison?: () => void;
  private globalMapView = newSemanticGlobalMapViewState();
  private unsubscribeGlobalMap?: () => void;
  private cleanupGlobalMap?: () => void;
  private neighborhoodView: SemanticNeighborhoodViewState = { query: "" };
  private unsubscribeNeighborhood?: () => void;
  private unsubscribeTopology?: () => void;
  private cleanupTopology?: () => void;
  private topologyView = newTopologyViewState();
  private connectSetup?: ConnectSetupState;
  private connectConfirmation?: ConnectSyncConfirmation;
  private connectResult?: ConnectResult;
  private deepSetup?: DeepSetupState;
  private knowledgeElapsedTimer?: number;
  private knowledgeConfirmation?: DeepKnowledgeConsent;
  private cleanupRecall?: () => void;
  private recallFocusKey?: string;
  private restoreSearch = false;
  private searchReturn?: () => void;
  private pausedAnswer?: { id: string; value: string };
  private authoringContext?: { sourcePath?: string; selectionLength?: number };
  private dueWakeup?: number;
  private dueWindow?: Window;
  private semanticSetup?: SemanticSetupState;
  private epoch = 0;
  private body?: HTMLElement;
  private status?: HTMLElement;
  private navigationMessage?: string;
  private changingProfile = false;
  private startInstructions=false;
  startWithInstructions():void {this.startInstructions=true;this.route={page:"instructions"};}
  private route: VeynrelHealthRoute = { page: "home" };
  private lastFindingsRoute = findingsRoute();
  private routeContexts = new Map<string, { scroll: number; focus: string | null; disclosures: Map<string, boolean>; paths: boolean; snooze: boolean }>();
  private restoreRouteContext?: string;
  private areaIndex?: VaultScopeIndex;
  private workbench?: ReviewListView;
  private batchRun?:{element:HTMLElement;dispose():void};
  private incoming?:ReturnType<NonNullable<VeynrelToolsPort["mountInbox"]>>;
  startWithInbox():void {this.startInstructions=true;this.route={page:"material-inbox"};}
  openInbox():void {this.navigate({page:"material-inbox"});}
  private classifier?:ReturnType<NonNullable<VeynrelToolsPort["mountClassify"]>>;
  startWithClassify():void {this.startInstructions=true;this.route={page:"classify"};}
  openClassify(source?:import("../../floating/editorSource").EditorSource):void {this.navigate({page:"classify"});if(source)this.classifier?.capture(source);}
  private rulesView?:{element:HTMLElement;dispose():void};
  startWithRules():void {this.startInstructions=true;this.route={page:"vault-rules"};}
  openRules():void {this.navigate({page:"vault-rules"});}
  private instructions?:{element:HTMLElement;dispose():void;selectRecall():void};
  private portrait?: PortraitView;
  private scenario?: SemanticScenarioView;
  private scenarioEntry?: SemanticEntry;
  private scenarioRevision = -1;
  private semanticReturn?: Extract<VeynrelHealthRoute, { page: "semantic-scenario" }>;
  private workbenchRevision = -1;
  private shellMain?: ReturnType<typeof renderWorkspaceShell>;
  private shellLanguage = currentLanguage();
  private shellRevision = -1;
  private scopeAcknowledged = false;
  private scopeRevision = 0;
  private pendingTool?: VeynrelToolAction;
  private processingClusters: ProcessingClusters = "loading";
  private processingRevision = 0;
  private toolSelection: ToolsState = {};
  private searchQuery = { value: "" };
  private noteQuery = "";
  private noteLimit = 80;
  private shellState = { menuOpen: false };
  private sceneObserver?: IntersectionObserver;
  // Until the first paint or interaction the new view has no scroll history.
  // Reading its viewport solely to discard it forces layout of the outgoing page.
  private initialViewport = false;
  private readonly viewportUsed = () => { this.initialViewport = false; };
  private stopVisibility?: () => void;
  private findingMutationErrorRoute?: FindingsRoute;
  private expandedPaths = false;
  private expandedSnooze = false;
  private focusDestination?: "heading" | "detail" | "recall-question" | "recall-answer" | "knowledge-confirmation" | "recall-authoring" | "connect-confirmation";

  constructor(leaf: WorkspaceLeaf, private readonly controller: HealthPluginController, private readonly tools: VeynrelToolsPort,
    private readonly semantic?: SemanticIntelligencePort, private readonly recall?: RecallProductPort,
    private readonly deep?: DeepIntelligencePort, private readonly authoring?: RecallAuthoringPort, private readonly connect?: ConnectPort,
    private readonly topology?: VaultTopologyPort, private readonly neighborhood?: SemanticNeighborhoodPort, private readonly globalMap?: SemanticGlobalMapPort, private readonly comparison?: ConnectionComparisonPort,
    private readonly workbenchHost?: { pair: PairReviewPort; create(scope: SemanticMapScope, graphical?: boolean): WorkbenchData }) { super(leaf); }
  getViewType(): string { return VEYNREL_HEALTH_VIEW_TYPE; }
  getDisplayText(): string { return t("@health.title"); }
  getIcon(): string { return "activity"; }

  async onOpen(): Promise<void> {
    const epoch = ++this.epoch;
    this.contentEl.empty(); this.contentEl.addClass("veynrel-health-view");
    // Keep the live region mounted while the inexpensive dashboard content is replaced.
    this.status = this.contentEl.createDiv({ cls: "veynrel-health-status", attr: { role: "status", "aria-live": "polite", "aria-atomic": "true" } });
    this.status.setText(t("@health.loading"));
    this.body = this.contentEl.createDiv({ cls: "veynrel-workspace" });
    const ws = this.app.workspace;
    if (ws.on) {
      let focused = false;
      const ref = ws.on("active-leaf-change", leaf => {
        focused = leaf === this.leaf;
        if (leaf !== this.leaf || !this.restoreSearch) return;
        this.restoreSearch = false;
        this.contentEl.ownerDocument.defaultView?.requestAnimationFrame(() => {
          if (focused && this.route.page === "home")
            this.body?.querySelector<HTMLElement>('[data-health-action="overview-query"]')?.focus({ preventScroll: true });
        });
      });
      this.searchReturn = () => ws.offref(ref);
    }
    this.areaIndex = new VaultScopeIndex(this.app.vault, () => {
      this.scopeRevision++; this.scopeAcknowledged = false; this.pendingTool = undefined; this.knowledgeConfirmation = undefined;
      if (this.route.page === "recall") this.leaveRecall();
      this.render();
    },this.startInstructions || this.route.page==="home");
    const ownerWindow = this.contentEl.ownerDocument.defaultView;
    if (ownerWindow?.IntersectionObserver) {
      this.initialViewport = true;
      this.contentEl.addEventListener("scroll", this.viewportUsed, { once: true });
      this.contentEl.addEventListener("focusin", this.viewportUsed, { once: true });
      this.sceneObserver = new ownerWindow.IntersectionObserver(entries => {
        this.viewportUsed();
        this.contentEl.setAttribute("data-scene-visible", String(entries.some(entry => entry.isIntersecting)));
      });
      this.sceneObserver.observe(this.contentEl);
    }
    const ownerDocument = this.contentEl.ownerDocument;
    const visibility = (): void => this.contentEl.setAttribute("data-document-hidden", String(ownerDocument.hidden));
    ownerDocument.addEventListener?.("visibilitychange", visibility); visibility();
    this.stopVisibility = () => ownerDocument.removeEventListener?.("visibilitychange", visibility);
    try {
      await this.controller.getHealthService();
      if (epoch !== this.epoch) return;
      this.unsubscribe?.();
      this.unsubscribe = this.controller.subscribe(() => this.render());
      this.unsubscribeSemantic?.();
      this.unsubscribeSemantic = this.semantic?.subscribe(() => this.render());
      this.unsubscribeDeep?.();
      this.unsubscribeDeep = this.deep?.subscribe(() => this.render());
      this.unsubscribeAuthoring?.();
      this.unsubscribeAuthoring = this.authoring?.subscribe(cause => {
        // Activating the workspace can echo an unchanged layout after initial focus.
        // Never skip settings, confirmation, generation or controller notifications.
        if (cause === "workspace" && this.route.page === "recall" && !this.focusDestination && this.authoringContext) {
          const next = this.authoring!.getSnapshot();
          if (next.state === "idle" && next.sourcePath === this.authoringContext.sourcePath &&
            next.selectionLength === this.authoringContext.selectionLength) return;
        }
        this.render();
      });
      this.unsubscribeConnect?.();
      this.unsubscribeConnect = this.connect?.subscribe(() => { this.connectResult = undefined; this.render(); });
      this.unsubscribeComparison?.();
      this.unsubscribeComparison = this.comparison?.subscribe(() => {
        syncConnectionComparison(this.comparisonView, this.comparison?.getSnapshot().comparison);
        if (this.route.page === "connection-opportunities") this.render();
      });
      this.unsubscribeGlobalMap?.();
      let globalSnapshot = this.globalMap?.getSnapshot();
      this.unsubscribeGlobalMap = this.globalMap?.subscribe(() => {
        const next = this.globalMap!.getSnapshot();
        const progressOnly = globalSnapshot?.state === "loading" && next.state === "loading" && next.map === globalSnapshot.map;
        globalSnapshot = next;
        if (this.route.page !== "semantic-map") return;
        if (progressOnly) {
          const message = globalSemanticMapStatus(next) ?? "";
          this.status?.setText(message);
          this.body?.querySelector<HTMLElement>(".veynrel-global-map-status")?.setText(message);
        } else this.render();
      });
      this.unsubscribeNeighborhood?.();
      this.unsubscribeNeighborhood = this.neighborhood?.subscribe(() => this.render());
      this.unsubscribeTopology?.();
      this.unsubscribeTopology = this.topology?.subscribe(() => this.render());
      this.render();
    } catch {
      if (epoch === this.epoch) {
        this.status?.setText(t("@health.error.load"));
        this.body?.createEl("p", { text: t("@health.error.load"), cls: "veynrel-workspace-message veynrel-health-status-error" });
      }
    }
  }

  async onClose(): Promise<void> {
    this.batchRun?.dispose();this.batchRun=undefined;
    this.incoming?.dispose();this.incoming=undefined;
    this.classifier?.dispose();this.classifier=undefined;
    this.rulesView?.dispose();this.rulesView=undefined;
    this.instructions?.dispose();this.instructions=undefined;
    this.portrait?.dispose(); this.portrait = undefined;
    this.scenario?.dispose(); this.scenario = undefined; this.scenarioEntry = undefined; this.semanticReturn = undefined;
    this.workbench?.dispose(); this.workbench = undefined; this.shellMain = undefined;
    this.searchReturn?.(); this.searchReturn = undefined; this.restoreSearch = false;
    this.searchQuery.value = ""; this.toolSelection = {};
    this.areaIndex?.dispose(); this.areaIndex = undefined;
    this.sceneObserver?.disconnect(); this.sceneObserver = undefined;
    this.contentEl.removeEventListener("scroll", this.viewportUsed);
    this.contentEl.removeEventListener("focusin", this.viewportUsed);
    this.initialViewport = false;
    this.stopVisibility?.(); this.stopVisibility = undefined;
    this.scopeAcknowledged = false; this.pendingTool = undefined; this.shellState.menuOpen = false; this.noteQuery = ""; this.noteLimit = 80;
    this.clearKnowledgeElapsedTimer();
    this.unsubscribeComparison?.(); this.unsubscribeComparison = undefined; this.comparisonView = newConnectionComparisonViewState();
    this.unsubscribeGlobalMap?.(); this.unsubscribeGlobalMap = undefined;
    this.cleanupGlobalMap?.(); this.cleanupGlobalMap = undefined; this.globalMapView = newSemanticGlobalMapViewState();
    this.unsubscribeNeighborhood?.(); this.unsubscribeNeighborhood = undefined;
    this.neighborhoodView = { query: "" };
    this.epoch++; this.unsubscribe?.(); this.unsubscribe = undefined;
    this.unsubscribeTopology?.(); this.unsubscribeTopology = undefined;
    this.cleanupTopology?.(); this.cleanupTopology = undefined; this.topologyView = newTopologyViewState();
    this.leaveRecall(); this.dueWindow = undefined;
    this.unsubscribeSemantic?.(); this.unsubscribeSemantic = undefined; this.semanticSetup = undefined;
    this.unsubscribeDeep?.(); this.unsubscribeDeep = undefined; this.deepSetup = undefined;
    this.unsubscribeAuthoring?.(); this.unsubscribeAuthoring = undefined; this.authoringContext = undefined;
    this.unsubscribeConnect?.(); this.unsubscribeConnect = undefined;
    this.connectSetup = undefined; this.connectConfirmation = undefined; this.connectResult = undefined;
    this.knowledgeConfirmation = undefined;
    this.body = undefined; this.status = undefined; this.navigationMessage = undefined;
    this.findingMutationErrorRoute = undefined;
    this.changingProfile = false;
    this.routeContexts.clear(); this.restoreRouteContext = undefined; this.lastFindingsRoute = findingsRoute();
    this.route = { page: "home" }; this.expandedPaths = false; this.expandedSnooze = false; this.focusDestination = undefined;
    this.contentEl.empty();
    // Scans belong to the plugin controller and continue after this view closes.
  }

  private openingStudy = false;
  private render(): void {
    if (this.openingStudy || !this.body || !this.status || !this.areaIndex) return;
    this.clearKnowledgeElapsedTimer();
    const state = this.controller.getState();
    const model = healthHomeViewModel(state, Boolean(resolveHealthNote(this.app, state.recommendationFinding?.notePaths[0])));
    const onboarding = healthOnboardingViewModel(state, model);
    const active = this.contentEl.ownerDocument.activeElement;
    const hadFocus = active && this.contentEl.contains(active);
    const neighborhoodFocus = this.route.page === "semantic-neighborhood" ? this.neighborhoodView.focusAction : undefined;
    const globalFocus = this.route.page === "semantic-map" ? this.globalMapView.focusAction : undefined;
    this.globalMapView.focusAction = undefined;
    this.neighborhoodView.focusAction = undefined;
    const focusKey = hadFocus ? neighborhoodFocus ?? globalFocus ?? active.getAttribute("data-health-action") ?? active.getAttribute("data-health-focus-action") : null;
    const scanRoute = this.route, scanScope = this.scopeRevision;
    const scan = (): void => {
      if (this.route !== scanRoute || this.scopeRevision !== scanScope) return;
      this.navigationMessage = undefined;
      if (this.controller.getState().busy || this.controller.getState().savingPreferences) return;
      const epoch = this.epoch;
      const run = (): void => { if (epoch === this.epoch) void this.controller.runLocalScan(); };
      if (!state.preferences.onboardingCompleted) void this.controller.updatePreferences({ onboardingCompleted: true }).then(saved => { if (saved) run(); });
      else run();
    };
    const openNote = (): void => { void this.openNote(this.controller.getRecommendationPath()); };
    const choose = (profile: VaultProfile): void => { void this.savePreferences({ profile, profileChosen: true }); };
    const normal = !model.recovery && !state.recovering;
    if (!normal && this.route.page === "recall") this.leaveRecall();
    if (!normal && this.portrait) { this.portrait.dispose(); this.portrait = undefined; }
    if (!normal && !this.startInstructions) this.route = { page: "home" };
    if (!normal) { this.connectSetup = undefined; this.connectConfirmation = undefined; this.semanticSetup = undefined; this.deepSetup = undefined; this.knowledgeConfirmation = undefined; }
    // A newer scan/mutation or a dominant recovery/onboarding surface ends the failed interaction.
    if (state.busy || !normal) this.findingMutationErrorRoute = undefined;
    this.cleanupGlobalMap?.(); this.cleanupGlobalMap = undefined;
    this.cleanupRecall?.(); this.cleanupRecall = undefined;
    this.cleanupTopology?.(); this.cleanupTopology = undefined;
    if (this.dueWakeup !== undefined) this.dueWindow?.clearTimeout(this.dueWakeup);
    this.dueWakeup = undefined;
    const enteringPage = this.body.getAttribute("data-page") !== this.route.page;
    const searchSelection = (focusKey === "scope-search" || focusKey === "finding-search" || focusKey === "overview-query" || focusKey === "tool-search") ? [(active as HTMLInputElement).selectionStart, (active as HTMLInputElement).selectionEnd] : undefined;
    const preserveViewport = normal && !enteringPage && !this.focusDestination;
    const scrollTop = preserveViewport ? this.contentEl.scrollTop : 0;
    const scrollLeft = preserveViewport ? this.contentEl.scrollLeft : 0;
    const disclosures = new Map<string, boolean>();
    if (!enteringPage && normal) for (const detail of Array.from(this.body.querySelectorAll<HTMLDetailsElement>("details[data-health-disclosure]"))) {
      disclosures.set(detail.getAttribute("data-health-disclosure")!, detail.open);
    }
    this.body.setAttribute("data-page", this.route.page);
    const scope = this.areaIndex;
    if (!normal || enteringPage || !this.shellMain || this.shellRevision !== this.scopeRevision || this.shellLanguage !== currentLanguage()) {
      this.body.empty();
      this.shellMain = normal ? renderWorkspaceShell(this.body, this.route, scope, this.app.vault.getName(),
        route => this.navigate(route), path => this.selectScope(path), this.shellState, () => this.tools.openTagTaxonomy(structuredClone(scope.selection), this.controller.listFindings()), this.tools.openLocalTag ? () => { if (!this.controller.getState().busy) this.tools.openLocalTag!(); } : undefined, this.tools.openSettings ? () => this.tools.openSettings!() : undefined, () => this.tools.openOperationHistory(), this.app) : undefined;
      this.shellRevision = this.scopeRevision; this.shellLanguage = currentLanguage();
    }
    const main = this.shellMain?.main ?? this.body;
    // Keep the mounted pair session and browser DOM alive during unrelated source notifications.
    if (normal && !this.focusDestination && this.route.page === "discover" && this.workbench && this.workbenchRevision === this.scopeRevision &&
      main.contains(this.workbench.element)) {
      this.workbench.update(this.controller.listFindings()); return;
    }
    if (normal && this.route.page === "semantic-scenario" && this.scenarioEntry === this.route.entry && this.scenarioRevision === this.scopeRevision && this.scenario && main.contains(this.scenario.element)) {
      this.scenario.update(); return;
    }
    if (normal && this.route.page === "portrait" && this.portrait && main.contains(this.portrait.element)) {
      this.portrait.updateProfile(state.preferences.profile); return;
    }
    if (normal && this.route.page==="process" && this.batchRun && main.contains(this.batchRun.element)) return;
    if(normal && this.route.page==="material-inbox" && this.incoming && main.contains(this.incoming.element))return;
    if (normal && this.route.page==="classify" && this.classifier && main.contains(this.classifier.element)) return;
    if (normal && this.route.page==="vault-rules" && this.rulesView && main.contains(this.rulesView.element)) return;
    if (normal && this.route.page==="instructions" && this.instructions && main.contains(this.instructions.element)) return;
    main.empty();
    const feedback = main.createDiv({ cls: "veynrel-workspace-message", attr: { "data-workspace-message": "true" } });
    const surface = main.createDiv({ cls: enteringPage ? "veynrel-health-page-enter" : "" });
    const scoped = scope.selection.kind === "folder";
    const gate = (target: HTMLElement, proceed: () => void): void => {
      const box = target.createDiv({ cls: "veynrel-scope-handoff" });
      box.createEl("p", { text: t("@workspace.handoff-description", { scope: scopeName(scope) }) });
      box.createEl("p", { text: this.pendingTool ? t(`@tools.${this.pendingTool}.description`) : t(this.route.page === "recall"
        ? "@workspace.global-queue" : ["health", "findings"].includes(this.route.page) ? "@workspace.health-coverage" : this.route.page === "topology" ? "@workspace.topology-coverage" : "@workspace.map-coverage") });
      const revision = this.scopeRevision, route = this.route;
      let consumed = false;
      healthButton(box, t("@workspace.continue"), () => {
        if (!consumed && this.scopeRevision === revision && this.route === route) { consumed = true; proceed(); }
      }, "scope-continue");
    };
    const routeNeedsScope = ["health", "findings", "recall", "topology", "semantic-map", "semantic-neighborhood", "connection-opportunities"].includes(this.route.page);
    let focusedRecallHeading = false;
    const gated = normal && scoped && routeNeedsScope && !this.scopeAcknowledged;
    if (normal && this.pendingTool) {
      const action = this.pendingTool, route = this.route;
      gate(surface, () => { this.pendingTool = undefined; this.render(); void this.launchTool(action, route, true); });
      healthButton(surface, t("@workspace.cancel"), () => { this.pendingTool = undefined; this.render(); }, "scope-cancel");
    }
    if (normal && scoped && routeNeedsScope && this.scopeAcknowledged) surface.createEl("p", { cls: "veynrel-scope-handoff", text: t("@workspace.actual-scope") });
    const deepSnapshot = normal && (this.route.page === "health" || this.route.page === "settings") ? this.deep?.getSnapshot() : undefined;
    const semanticSnapshot = normal && ["home", "semantic", "settings", "discover"].includes(this.route.page) ? this.semantic?.getSnapshot() : undefined;
    const discover = normal && this.route.page === "discover" ? discoverViewModel(semanticSnapshot, state) : undefined;
    const recallSnapshot = normal && this.route.page === "recall" ? this.recall?.getSnapshot() : undefined;
    const recall = recallSnapshot ? recallViewModel(recallSnapshot) : undefined;
    const authoring = recall && !recallSnapshot?.session ? this.authoring?.getSnapshot() : undefined;
    this.authoringContext = authoring?.state === "idle" ? { sourcePath:authoring.sourcePath, selectionLength:authoring.selectionLength } : undefined;
    const connectSnapshot = normal && this.route.page === "connect" ? this.connect?.getSnapshot() : undefined;
    if (scope.selection.kind === "folder" && scope.selection.missing && ["health", "findings", "discover"].includes(this.route.page)) {
      surface.createEl("p", { text: t("@workspace.missing"), attr: { role: "alert" } });
    } else if (gated) {
      gate(surface, () => { this.scopeAcknowledged = true; this.render(); if (this.route.page === "recall") void this.recall?.initialize(); });
    } else if (normal && this.workbenchHost && (
      this.route.page === "topology" ||
      this.route.page === "semantic-map" && this.globalMap?.createSession ||
      this.route.page === "semantic-neighborhood" && this.neighborhood?.createSession ||
      this.route.page === "connection-opportunities" && this.globalMap?.createSession)) {
      const page = this.route.page;
      this.openSemanticEntry(page === "topology" ? "map" : page === "semantic-map" ? "focus" : page === "semantic-neighborhood" ? "neighborhood" : "opportunities"); return;
    } else if (normal && this.route.page === "home") {
      const port = this.recall, snapshot = port?.getSnapshot(), plan = port?.studyPlan?.();
      const current = () => this.route === scanRoute && this.scopeRevision === scanScope && this.body?.contains(surface)
        && !this.controller.getState().busy;
      const move = !scoped && this.tools.preparedMove?.();
      renderOverview(surface, state, this.controller.listFindings(), semanticSnapshot, {
        snapshot, plan, area: scopeName(scope), scoped, menu: this.shellMain!.renderMenu,
        incoming: scoped ? undefined : this.tools.inboxStatus?.(),
        check: scoped ? () => this.navigate({ page: "health" }) : scan,
        importCards: !scoped && this.authoring?.openPortability && port?.importInventory ? mode => {
          if (current() && !port.getSnapshot().session) this.authoring?.openPortability?.(mode);
        } : undefined,
        move: move ? { ...move, open: () => {
          if (current()) move.open(() => {
            if (this.route !== scanRoute || !this.body) return;
            const doc = this.contentEl.ownerDocument;
            const restore = !doc.activeElement || doc.activeElement === doc.body || this.body.contains(doc.activeElement);
            this.render();
            if (restore) (this.body.querySelector<HTMLElement>('[data-health-action="overview-transfer"]')
              ?? this.body.querySelector<HTMLElement>('[data-health-action="overview-inbox"]'))?.focus({ preventScroll: true });
          });
        } } : undefined,
        manual: this.authoring?.addManual ? () => {
          if (!current() || port?.getSnapshot().session) return;
          this.navigate({ page: "recall" });
          const form = this.body?.querySelector<HTMLDetailsElement>("[data-manual-entry]");
          if (form) { form.open = true; form.querySelector("textarea")?.focus(); }
          else {
            const author = this.body?.querySelector<HTMLElement>(".veynrel-recall-authoring");
            author?.setAttribute("tabindex", "-1");
            author?.focus();
          }
        } : undefined,
        resume: () => {
          if (current() && port?.getSnapshot().session?.card) void this.resumeReview(port);
        },
        study: (limit, tag) => {
          if (!port || !current() || scoped || !plan || port.studyPlan?.() !== plan) return;
          if (tag !== undefined && !plan.topics.some(topic => topic.tag === tag)) return;
          // Navigation and tag selection are synchronous. Paint the busy state before yielding.
          if (this.openingStudy) return;
          this.openingStudy = true;
          try {
            this.navigate({ page: "recall" });
            if (VeynrelHealthView.recallViews.get(port) !== this || scope.selection.kind !== "all") return;
            if (tag !== undefined) port.setScope?.({ ...snapshot?.scope, tag });
            if (tag !== undefined && port.getSnapshot().scope?.tag !== tag) return;
            this.authoring?.cancelConfirmation();
            void port.startSession(limit);
          } finally {
            this.openingStudy = false;
            this.render();
          }
        },
        find: () => { if (current() && !scoped && port?.studyPlan?.() && !port.getSnapshot().summary?.active) void port.refreshCards(); },
        undo: id => {
          if (!current() || scoped || !port || port.getSnapshot().undoId !== id) return;
          this.navigate({ page: "recall" });
          void port.undoRating?.(id);
        },
        history: () => this.tools.openOperationHistory(),
        repair: !scoped && this.tools.openLocalNoteRepair ? path => { if (current()) this.tools.openLocalNoteRepair!(path); } : undefined,
        compare: () => this.compareCards(),
        related: () => this.openSemanticEntry("neighborhood", this.authoring?.currentSourcePath?.()),
        navigate: route => this.navigate(route), search: query => {
          if (!current()) return;
          this.restoreSearch = true;
          this.semantic?.openSearch(query);
        },
        setup: () => this.settingsAction("semantic"),
      }, this.searchQuery, scope.snapshot, scope.available?undefined:()=>{scope.activate();this.render();});
      // A synchronous navigation through Home must not arm a redundant timer.
      if (plan && plan.until < Infinity) queueMicrotask(() => {
        if (this.body?.contains(surface) && this.route === scanRoute) this.wakeAt(plan.until);
      });
    } else if (normal && this.route.page === "semantic-scenario" && this.workbenchHost) {
      const entry = this.route.entry;
      if (!this.scenario || this.scenarioEntry !== entry || this.scenarioRevision !== this.scopeRevision) {
        const navigation = this.scenarioEntry === entry ? this.scenario?.captureNavigation() : undefined;
        this.scenario?.dispose();
        const actual = this.semanticScope();
        this.scenario = new SemanticScenarioView(this.app, surface, this.workbenchHost.create(actual, true), this.workbenchHost.pair,
          this.semantic, { ...entry, scope: actual }, { back: () => this.navigate({ page: "semantic" }),
            settings: () => { if (this.route.page === "semantic-scenario") this.semanticReturn = this.route; this.scenario?.suspend(); this.openSemanticSetup(); },
            openNote: path => { void this.openNote(path); }, history: () => this.tools.openOperationHistory() }, this.contentEl);
        if (navigation) this.scenario.restoreNavigation(navigation);
        this.scenarioEntry = entry; this.scenarioRevision = this.scopeRevision;
      } else { surface.appendChild(this.scenario.element); this.scenario.update(); }
    } else if (normal && this.route.page === "semantic") {
      const page = surface.createEl("section", { cls: "veynrel-semantic-landing" });
      workspaceHeading(page, t("@ux.semantic"));
      renderSearchEntry(page, semanticSnapshot, this.searchQuery, query => this.semantic?.openSearch(query), () => this.settingsAction("semantic"));
      const modes = page.createDiv({ cls: "veynrel-semantic-grid" });
      for (const [key, icon] of [["map", "network"], ["families", "layers"], ["notes", "files"], ["neighborhood", "circle-dot"], ["opportunities", "link"], ["focus", "focus"]] as const) {
        const panel = renderActionPanel(modes, `semantic-mode-${key}`, t(`@followup.semantic.${key}`), icon,
          t(`@followup.semantic.${key}-description`), t(`@followup.semantic.${key}-action`), () => {
            this.openSemanticEntry(key === "notes" ? "pair" : key);
          });
        if (key === "map") panel.addClass("veynrel-panel-primary");
      }
      renderActionPanel(modes, "semantic-similar", t("@overview.similar"), "copy", t("@followup.semantic.similar-description"),
        t("@followup.semantic.similar-action"), () => this.openSemanticEntry("similar"));
    } else if (normal && this.route.page === "process") {
      const route = this.route;
      const history=this.tools.batchHistory;
      if (this.batchRun) surface.appendChild(this.batchRun.element);
      else renderProcessing(surface, this.processingClusters, {
        history: history && {latest: ()=>history.latest(), open: id=>{
          surface.empty();
          this.batchRun=history.mount(surface,()=>{
            this.batchRun?.dispose();this.batchRun=undefined;this.render();
            this.contentEl.querySelector<HTMLElement>('[data-health-action="batch-history"]')?.focus();
          },id);
        }},
        atomization: () => { void this.launchTool("openAtomization", route, true); },
        batch: () => { void this.launchTool("openBatchProcessing", route); },
        mocs: () => { void this.launchTool("generateMocs", route); },
        audit: () => { void this.launchTool("openDeepAudit", route); },
        refresh: () => { void this.refreshProcessing(route); },
      });
    } else if (normal && this.route.page === "history") {
      const route = this.route;
      workspaceHeading(surface, t("@workspace.history"), t("@workspace.history-description"));
      surface.createEl("p", { text: t("@workspace.batch-history") });
      for (const action of ["openOperationHistory", "openBatchProcessing"] as const) {
        const row = surface.createDiv({ cls: "veynrel-tool-entry" });
        row.createEl("p", { text: t(`@tools.${action}.description`) });
        healthButton(row, t(`@tools.${action}`), () => { void this.launchTool(action, route); }, `tool-${action}`);
      }
    } else if (normal && this.route.page === "connection-opportunities" && this.comparison) {
      renderConnectionComparison(surface, this.comparison, this.comparisonView, {
        back: () => this.navigate({ page: "discover" }), openNote: (path) => { void this.openNote(path); },
        openPair: (left, right) => { void this.openPair(left, right); },
        explore: (path) => { if (this.neighborhood) { this.navigate({ page: "semantic-neighborhood", returnTo: "connection-opportunities" }); void this.neighborhood.load(path); } },
      });
    } else if (normal && this.route.page === "semantic-map" && this.globalMap) {
      this.cleanupGlobalMap = renderSemanticGlobalMap(surface, this.globalMap, this.globalMapView, {
        back: () => this.navigate({ page: "discover" }), openNote: (path) => { void this.openNote(path); },
        explore: (path) => { if (this.neighborhood) { this.navigate({ page: "semantic-neighborhood", returnTo: "semantic-map" }); void this.neighborhood.load(path); } },
      });
    } else if (normal && this.route.page === "semantic-neighborhood" && this.neighborhood) {
      const returnTo = this.route.returnTo ?? "discover";
      renderSemanticNeighborhood(surface, this.neighborhood, this.neighborhoodView, {
        returnTo, back: () => this.navigate({ page: returnTo }), openNote: (path) => { void this.openNote(path); },
      });
    } else if (normal && this.route.page === "topology" && this.topology) {
      this.cleanupTopology = renderTopology(surface, this.topology, this.topologyView, {
        back: () => this.navigate({ page: "discover" }), openNote: (path) => { void this.openNote(path); },
      });
    } else if(normal && this.route.page==="material-inbox"){
      if(this.incoming)surface.appendChild(this.incoming.element);
      else this.incoming=this.tools.mountInbox?.(surface,()=>this.openRules());
    } else if(normal && this.route.page==="classify"){
      if(this.classifier)surface.appendChild(this.classifier.element);
      else this.classifier=this.tools.mountClassify?.(surface,()=>this.openRules(),()=>{this.classifier?.dispose();this.classifier=undefined;this.navigate({page:"tools"});});
    } else if(normal && this.route.page==="vault-rules"){
      if(this.incoming)healthButton(surface,t("@polish.catalog.material-inbox"),()=>this.openInbox(),"back-material-inbox");
      if(this.classifier)healthButton(surface,t("@polish.catalog.classify"),()=>this.openClassify(),"back-classify");
      if(this.rulesView)surface.appendChild(this.rulesView.element);else this.rulesView=this.tools.mountVaultRules?.(surface);
    } else if (normal && this.route.page==="instructions") {
      if(this.instructions)surface.appendChild(this.instructions.element);else this.instructions=this.tools.mountInstructions?.(surface,this.leaf);
    } else if (normal && this.route.page === "portrait") {
      if (!this.portrait) this.portrait = new PortraitView(this.app, surface, this.contentEl, scope, state.preferences.profile,
        () => (this.scenarioRevision === this.scopeRevision ? this.scenario?.data.semantic : undefined) ?? this.globalMap, () => this.navigate({ page: "semantic" }), () => this.tools.portraitRegistryPath?.());
      else { surface.appendChild(this.portrait.element); this.portrait.updateProfile(state.preferences.profile); }
    } else if (normal && this.route.page === "tools") {
      const route = this.route;
      renderTools(surface, toolsViewModel(), (action) => { void this.launchTool(action, route); }, (page) => this.navigate({ page }), this.toolSelection, this.app, tool => {
        if (tool.action) return typeof this.tools[tool.action] === "function";
        switch (tool.page) {
          case "instructions": return !!this.tools.mountInstructions;
          case "material-inbox": return !!this.tools.mountInbox;
          case "classify": return !!this.tools.mountClassify;
          case "recall": return !!this.recall;
          case "connect": return !!this.connect;
          default: return !!tool.page;
        }
      }, this.recall && !scoped ? () => this.compareCards() : undefined);
    } else if (normal && this.route.page === "settings") {
      if (this.semanticReturn) healthButton(surface, "← " + t("@routes.return"), () => { const target = this.semanticReturn; this.semanticReturn = undefined; if (target) this.navigate(target); }, "semantic-setup-return");
      const route = this.route;
      if (this.deepSetup) this.renderDeep(surface);
      else if (this.semanticSetup) this.renderSemantic(surface);
      else {
        renderProductSettings(surface, settingsViewModel(this.deep?.getSnapshot(), this.semantic?.getSnapshot(), this.connect?.getSnapshot()),
          (action) => { if (this.route === route) this.settingsAction(action); });
        renderHealthProfile(surface, model, {
          changeProfile: () => { this.changingProfile = !this.changingProfile; this.render(); }, chooseProfile: choose,
        }, this.changingProfile);
        const details = healthDetails(surface, t("@polish.connection-actions"), "connection-actions");
        details.createEl("p", { text: t("@polish.scope.index") });
        if (scoped && !this.scopeAcknowledged) gate(details, () => { this.scopeAcknowledged = true; this.render(); });
        else { this.renderSemantic(details); this.renderDeep(details); }
      }
    } else if (connectSnapshot) {
      this.renderConnect(surface);
    } else if (recall && this.recall) {
      const port = this.recall;
      focusedRecallHeading = enteringPage && !scoped && recall.mode === "overview" && this.focusDestination === "heading";
      this.cleanupRecall = renderRecall(surface, recall, {
        focusHeading: focusedRecallHeading,
        activity: (id,active) => port.answerActivity?.(id,active),
        draft: this.pausedAnswer,
        pause: (id, value) => {
          const s = port.getSnapshot();
          if (s.session?.card?.id !== id || recallViewModel(s).busy || !this.body?.contains(surface)) return;
          this.pausedAnswer = { id, value };
          this.navigate({ page: "home" }, false, true);
        },
        scope: scope => port.setScope?.(scope),
        vocabulary: port.setScope && (scope => {
          if (!this.body?.contains(surface) || port.getSnapshot().session) return;
          port.setScope?.(scope);
          const plan = port.studyPlan?.();
          if (plan?.available && port.getSnapshot().scope?.direction === scope.direction) void port.startSession(plan.available);
        }),
        refresh: () => { void port.refreshCards(); }, start: () => { this.authoring?.cancelConfirmation(); void port.startSession(); }, reveal: response => port.revealAnswer(response),
        rate: (rating) => { this.pausedAnswer = undefined; void port.rate(rating); }, back: () => { this.pausedAnswer = undefined; port.endSession(); }, source: () => { void port.openSourceNote(); },
        retry: () => { void port.retryLoad(); }, recover: () => port.requestRecovery(), cancelRecovery: () => port.cancelRecovery(),
        confirmRecovery: () => { void port.recoverStorage(); },
      });
      if (recallSnapshot?.loadState === "ready" && !recall.busy && port.history) renderMemory(surface, port, recallSnapshot);
      if (port.library && recallSnapshot?.loadState === "ready" && !recallSnapshot.session && !recall.busy) {
        const cleanup = this.cleanupRecall;
        const closeLibrary = renderRecallLibrary(surface, port, path => { void this.openNote(path); }, this.semantic, this.authoring);
        const closeExam = port.verifyStudy && renderExam(surface, this.app, port, path => { void this.openNote(path); });
        if (this.authoring?.openPortability && port.importInventory) {
          healthButton(surface,localLabel("Словарь и перенос карточек","Vocabulary and card transfer"),
            () => this.authoring?.openPortability?.(),"recall-portability").addClass("veynrel-quiet");
        }
        this.cleanupRecall = () => { closeExam?.(); closeLibrary(); cleanup(); };
      }
      if (authoring && this.authoring && recall.mode !== "confirm" && recall.mode !== "loading") {
        const author = this.authoring;
        renderRecallAuthoring(surface, authoring, {
          manual: author.addManual && ((path,line) => { void author.addManual?.(path,line); }),
          configureOptions: options => author.configure?.(options),
          openEditor:()=>this.openInstructions(true),
          savePrompt: prompt => { void author.savePrompt?.(prompt).then(() => this.render()).catch(() => { new Notice(t("@recall.authoring.invalid-options")); }); },
          request: () => { this.focusDestination = "recall-authoring"; author.requestGeneration(); },
          generate: () => { void author.generate(); }, cancel: () => author.cancelConfirmation(),
          configure: () => this.navigate({ page: "settings" }),
        });
      }
      const card = recallSnapshot?.session?.card;
      const focusKey = card ? `${card.id}:${recallSnapshot?.session?.reviewed}:${recallSnapshot?.session?.revealed}` : undefined;
      if (focusKey && focusKey !== this.recallFocusKey) this.focusDestination = recallSnapshot?.session?.revealed ? "recall-answer" : "recall-question";
      this.recallFocusKey = focusKey;
      // One wakeup for an idle overview, never polling or an automatically waiting review session.
      if (!recallSnapshot?.session && !recallSnapshot?.summary?.due && recallSnapshot?.nextDueAt !== undefined) {
        this.wakeAt(recallSnapshot.nextDueAt);
      }
    } else if (discover && this.workbenchHost) {
      if (!this.workbench || this.workbenchRevision !== this.scopeRevision) {
        const previous = this.workbench;
        previous?.dispose();
        const selection = scope.selection;
        const data = this.workbenchHost.create({ id: selection.kind === "all" ? "all" : `folder:${selection.path}`,
          revision: this.scopeRevision, paths: scope.snapshot.paths.filter(path => includesScope(selection, path)) }, false);
        const notes = {
          open: (path: string) => { void this.openNote(path); },
          tag: this.tools.openLocalTag ? (path: string) => this.tools.openLocalTag!(path) : undefined,
          link: this.tools.openLocalLink ? (paths: readonly [string, string]) => this.tools.openLocalLink!(paths) : undefined,
          studio: this.tools.openStudioNote ? (path: string) => this.tools.openStudioNote!(path) : undefined,
          atomize: (path: string) => this.tools.openAtomization(path),
          history: () => this.tools.openOperationHistory(),
        };
        this.workbench = new ReviewListView(surface, data, this.workbenchHost.pair, {
          notes, history: () => this.tools.openOperationHistory(), settings: () => this.navigate({ page: "settings" }),
          map: (parent, reviewed) => new WorkbenchView(parent, this.workbenchHost!.create(data.scope, true), this.workbenchHost!.pair, {
          notes, openNote: path => { void this.openNote(path); }, search: () => this.semantic?.openSearch(),
          settings: () => this.settingsAction("semantic"), history: () => this.tools.openOperationHistory(),
          decisions: reviewed, similar: () => this.semantic?.openSimilarNotes(), advanced: page => this.navigate({ page }),
        }, this.contentEl),
        }, this.contentEl);
        this.workbench.inheritNavigation(previous);
        this.workbenchRevision = this.scopeRevision;
      } else surface.appendChild(this.workbench.element);
      this.workbench.update(this.controller.listFindings());
    } else if (discover) {
      workspaceHeading(surface, t("@workspace.map"), scopeName(scope));
      const blocked = scoped && !this.scopeAcknowledged;
      const route = this.route, revision = this.scopeRevision;
      const current = (): boolean => this.route === route && this.scopeRevision === revision && !blocked;
      const explore = (page: "topology" | "semantic-neighborhood" | "semantic-map" | "connection-opportunities", load?: () => Promise<void>): void => {
        if (!current()) return;
        this.navigate({ page }, true); void load?.();
      };
      renderDiscover(surface, discover, action => { if (current()) this.semanticAction(action); },
        this.neighborhood ? () => explore("semantic-neighborhood", () => this.neighborhood!.prepare()) : undefined,
        this.globalMap ? () => explore("semantic-map", () => this.globalMap!.load()) : undefined,
        this.comparison ? () => explore("connection-opportunities", () => this.comparison!.load()) : undefined,
        () => { if (current()) this.tools.openOperationHistory(); }, {
          topology: this.topology ? () => explore("topology") : undefined, blocked,
          confirmScope: blocked ? target => gate(target, () => { this.scopeAcknowledged = true; this.render(); }) : undefined,
        });
      renderScopeNotes(surface, scope, this.noteQuery, this.noteLimit, {
        search: query => { this.noteQuery = query; this.noteLimit = 80; this.render(); },
        more: () => { this.noteLimit += 80; this.render(); }, open: path => { void this.openNote(path); },
      });
    } else if (normal && ["home", "health", "findings"].includes(this.route.page)) {
      renderCheckSummary(surface, state, scope.available ? scope.snapshot.paths.length : undefined, scan, path => { void this.openNote(path); });
      const route = this.route.page === "findings" ? this.route : this.lastFindingsRoute;
      const inbox = findingsInboxViewModel({ findings: this.controller.listFindings(), route,
        busy: state.busy, mutatingFindingId: state.mutatingFindingId });
      if (inbox.selectionLeftFilter) {
        this.route = { ...route, selectedFindingId: undefined };
        this.expandedPaths = false; this.expandedSnooze = false;
        this.navigationMessage = t(inbox.selectionResolved ? "@findings.resolved-scan" : "@findings.updated");
        if (hadFocus) this.focusDestination = "heading";
      }
      if (state.snapshot?.lastLocalScan || this.controller.listFindings().length) renderFindingsInbox(surface, inbox, {
        // Reading within this inbox keeps its acknowledged scope; a new tool or scope still needs its own handoff.
        filter: (filter) => {
          this.route = { ...route, offset: 0, ...filter, selectedFindingId: undefined }; this.lastFindingsRoute = { ...this.route };
          this.focusDestination = undefined; this.render();
        },
        select: (id) => this.navigate({ ...route, selectedFindingId: id }, this.scopeAcknowledged),
        back: () => this.navigate({ ...route, selectedFindingId: undefined }, this.scopeAcknowledged),
        openNote: (path) => { void this.openNote(path); }, tools: () => this.navigate({ page: "tools" }),
        repair: this.tools.openLocalNoteRepair ? path => this.tools.openLocalNoteRepair!(path) : undefined,
        compare: this.workbenchHost ? id => {
          const finding = this.controller.listFindings().find(item => item.id === id);
          if (finding && !this.controller.getState().busy) new FindingPairModal(this.app, finding, this.workbenchHost!.pair).open();
        } : undefined,
        dismiss: (id) => { void this.mutateFinding(id, () => this.controller.dismissFinding(id)); },
        snooze: (id, days) => { void this.mutateFinding(id, () => this.controller.snoozeFinding(id, snoozeDeadline(days))); },
        reopen: (id) => { void this.mutateFinding(id, () => this.controller.reopenFinding(id)); },
        togglePaths: () => { this.expandedPaths = !this.expandedPaths; this.render(); },
        toggleSnooze: () => { this.expandedSnooze = !this.expandedSnooze; this.render(); },
      }, this.expandedPaths, this.expandedSnooze);
      if (state.preferences.onboardingCompleted || state.snapshot?.lastLocalScan) {
        const details = healthDetails(surface, t("@workspace.saved-overview"), "check-saved");
        for (const card of model.cards) renderHealthCard(details, card, {
          scan, openNote, recover: () => {}, changeProfile: () => {}, chooseProfile: choose,
          findings: dimension => this.navigate(findingsRoute({ dimension: dimension ?? "all" }), this.scopeAcknowledged),
          recall: () => this.navigate({ page: "recall" }),
        });
        if (this.deep) this.renderDeep(healthDetails(surface, t("@workspace.audit"), "check-deep"));
      }
      const recallHealth = state.snapshot?.recall;
      if (recallHealth?.loadState === "ready" && state.preferences.onboardingCompleted) {
        const row = healthDetails(surface, t("@ux.recall"), "check-recall");
        row.setAttribute("data-insight", "recall");
        for (const metric of model.dashboard.recall.metrics) renderHealthMetric(row, metric);
      }
      if (state.preferences.onboardingCompleted && recallHealth?.loadState === "ready" && recallHealth.active > 0 && recallHealth.due === 0 && recallHealth.nextDueAt !== undefined) this.wakeAt(recallHealth.nextDueAt);
    } else if (normal || onboarding.step === "recovery") {
      renderHealthHome(surface.createDiv(), model, {
        scan, openNote,
        recover: () => {
          if (this.controller.getState().busy || !model.recovery) return;
          const scope = model.recovery.scope;
          new HealthRecoveryModal(this.app, scope, () => { void this.controller.recover(scope); }).open();
        },
        changeProfile: () => { this.changingProfile = !this.changingProfile; this.render(); }, chooseProfile: choose,
        findings: normal ? (dimension) => this.navigate(findingsRoute({ dimension: dimension ?? "all" })) : undefined,
        recall: normal && this.recall ? () => this.navigate({ page: "recall" }) : undefined,
        reviewFinding: normal ? (selectedFindingId) => this.navigate(findingsRoute({ selectedFindingId })) : undefined,
      }, normal && this.deep ? container => this.renderDeep(container) : undefined);
      const recallHealth = state.snapshot?.recall;
      if (normal && recallHealth?.loadState === "ready" && recallHealth.active > 0 && recallHealth.due === 0 && recallHealth.nextDueAt !== undefined) {
        this.wakeAt(recallHealth.nextDueAt);
      }
    } else {
      renderHealthOnboarding(surface, onboarding, model, state, {
        scan, openNote, choose,
        startLocal: () => {
          const epoch = this.epoch;
          if (state.savingPreferences || model.scanDisabled) return;
          void this.controller.updatePreferences({ profile: "mixed", profileChosen: true }).then(saved => {
            if (saved && epoch === this.epoch) scan();
          });
        },
        skip: () => { void this.savePreferences({ profile: "mixed", profileChosen: true, onboardingCompleted: true }); },
        complete: () => { void this.savePreferences({ onboardingCompleted: true }); },
      });
    }
    const restored = !gated && this.restoreRouteContext ? this.routeContexts.get(this.restoreRouteContext) : undefined;
    for (const detail of Array.from(this.body.querySelectorAll<HTMLDetailsElement>("details[data-health-disclosure]"))) {
      const open = (restored?.disclosures ?? disclosures).get(detail.getAttribute("data-health-disclosure")!);
      if (open !== undefined) detail.open = open;
    }
    const status = onboarding.step === "scan" ? onboarding.status : model.status;
    const mutationError = this.findingMutationErrorRoute === this.route;
    const semanticError = this.semanticSetup?.step === "form"
      ? semanticSetupError(this.semanticSetup.result, this.semanticSetup.draft.mode) : undefined;
    const semanticStatus = discover?.healthStatus ?? discover?.status ?? (semanticSnapshot?.busy ? semanticIntelligenceViewModel(semanticSnapshot).status
      : this.semanticSetup?.step === "connected" ? t("@semantic.connected") : undefined);
    const deepError = this.deepSetup?.step === "form" ? deepSetupError(this.deepSetup.result) : undefined;
    const deepStatus = deepSnapshot && (deepSnapshot.busy || deepSnapshot.state === "error" || deepSnapshot.state === "ready")
      ? deepIntelligenceViewModel(deepSnapshot).status : undefined;
    const primaryStatus = connectSnapshot ? connectResultMessage(this.connectSetup?.step === "form" ? this.connectSetup.result : this.connectResult) ?? connectViewModel(connectSnapshot).error ?? connectViewModel(connectSnapshot).status : recall ? (authoring ? recallAuthoringStatus(authoring) : undefined) ?? recall.status ?? "" : state.preferencesError ? t("@health.profile.save-failed") : state.savingPreferences ? t("@health.profile.saving")
      : mutationError ? t("@findings.update-failed") : state.mutatingFindingId ? t("@findings.saving")
      : semanticError ?? semanticStatus ?? this.navigationMessage ?? status ?? "";
    // A connection result must not hide a later Health scan, recovery or navigation message.
    const mapStatus = normal && (this.route.page === "health" || this.route.page === "topology") && this.topology ? topologyStatus(this.topology.getSnapshot()) : undefined;
    const neighborhoodMessage = this.route.page === "semantic-neighborhood" && this.neighborhood ? neighborhoodStatus(this.neighborhood.getSnapshot()) : undefined;
    const globalMessage = this.route.page === "semantic-map" && this.globalMap ? globalSemanticMapStatus(this.globalMap.getSnapshot()) : undefined;
    this.status.setText([this.route.page === "connection-opportunities" && this.comparison ? connectionComparisonStatus(this.comparison.getSnapshot()) ?? this.navigationMessage : this.route.page === "semantic-map" ? globalMessage ?? this.navigationMessage : this.route.page === "semantic-neighborhood" ? neighborhoodMessage ?? this.navigationMessage : this.route.page === "topology" ? this.navigationMessage : primaryStatus, deepError ?? (deepSnapshot ? knowledgeScanStatus(state) ?? deepStatus : undefined), mapStatus].filter(Boolean).join(" · "));
    // Routine state and setup errors already belong to their page sections. Keep
    // otherwise unrepresented failures/results visible below the rail as well.
    const healthNotice = model.statusError || state.outcome?.freshness === "stale" ||
      state.outcome?.findingsCommitted && !state.outcome.historyRecorded ? model.status : undefined;
    const recallNotice = recall?.error || recallSnapshot?.inventoryResult?.complete === false ||
      recallSnapshot?.inventoryResult?.committed === false ? recall?.status : undefined;
    const messages = [this.navigationMessage, state.preferencesError ? t("@health.profile.save-failed") : undefined,
      mutationError ? t("@findings.update-failed") : undefined, healthNotice,
      recallNotice, authoring?.result ? recallAuthoringStatus(authoring) : undefined];
    for (const message of new Set(messages.filter((message): message is string => Boolean(message)))) feedback.createEl("p", { text: message });
    this.status.toggleClass("veynrel-health-status-error", connectSnapshot ? Boolean(connectSnapshot.error || (this.connectResult && !this.connectResult.ok) || (this.connectSetup?.step === "form" && this.connectSetup.result && !this.connectSetup.result.ok)) : recall ? recall.error || Boolean(authoring?.result && authoring.result.status !== "success") : state.preferencesError || mutationError || model.statusError || Boolean(semanticError || deepError) || deepSnapshot?.state === "error");
    // Leave the sibling live region available to announce the running state.
    this.body.setAttribute("aria-busy", String(state.busy || state.savingPreferences || connectSnapshot?.busy));
    const heading = (): HTMLElement | null => this.body?.querySelector<HTMLElement>("[data-findings-heading]")
      ?? this.body?.querySelector<HTMLElement>("[data-health-heading]") ?? null;
    // Explicit navigation/step destinations retain their intentional focus behavior.
    if (focusedRecallHeading) {
      this.focusDestination = undefined;
    } else if (this.focusDestination) {
      const target = this.focusDestination === "connect-confirmation" ? this.body.querySelector<HTMLElement>("[data-connect-confirmation]")
        : this.focusDestination === "recall-question" ? this.body.querySelector<HTMLElement>("[data-recall-question]")
        : this.focusDestination === "recall-authoring" ? this.body.querySelector<HTMLElement>("[data-recall-authoring-confirmation]")
        : this.focusDestination === "knowledge-confirmation" ? this.body.querySelector<HTMLElement>("[data-knowledge-confirmation]")
        : this.focusDestination === "recall-answer" ? this.body.querySelector<HTMLElement>("[data-recall-answer]")
        : this.focusDestination === "detail" ? heading() : this.body.querySelector<HTMLElement>("[data-health-heading]");
      target?.focus(); this.focusDestination = undefined;
    } else if (hadFocus) {
      const target = focusKey ? this.body.querySelector<HTMLButtonElement>(`[data-health-action="${focusKey}"]`) : null;
      if ((enteringPage && focusKey !== "finding-search") || !normal) heading()?.focus();
      else if (target && !target.disabled) {
        target.focus({ preventScroll: true });
        if (searchSelection) (target as unknown as HTMLInputElement).setSelectionRange(searchSelection[0], searchSelection[1]);
      }
      else if (!focusKey && (active.getAttribute("data-health-heading") || active.getAttribute("data-findings-heading"))) heading()?.focus({ preventScroll: true });
      else {
        // Keep the keyboard near a temporarily disabled action. Carry its key on
        // the replacement parent so completion restores it only if focus stayed here.
        const nearby = target?.parentElement ?? (this.route.page === "semantic-neighborhood" ? heading() : undefined) ?? this.body;
        nearby.setAttribute("tabindex", "-1");
        if (focusKey && (target || this.route.page === "semantic-neighborhood")) nearby.setAttribute("data-health-focus-action", focusKey);
        nearby.focus({ preventScroll: true });
      }
    }
    if (preserveViewport) {
      // contentEl is the native ItemView scroll owner; DOM replacement can clamp it.
      this.contentEl.scrollTop = scrollTop;
      this.contentEl.scrollLeft = scrollLeft;
    }
    if (restored) {
      const target = restored.focus ? this.body.querySelector<HTMLButtonElement>(`[data-health-action="${restored.focus}"]`) : null;
      if (target && !target.disabled) target.focus({ preventScroll: true });
      this.contentEl.scrollTop = restored.scroll;
      this.restoreRouteContext = undefined;
    }
    // Metadata only, after onboarding/recovery. Product notifications flow through the Health controller.
    if (normal && (this.route.page === "home" || this.route.page === "health" && !gated)) this.controller.initializeRecall();
  }

  private selectScope(path?: string): void {
    if (!this.areaIndex) return;
    this.routeContexts.clear(); this.restoreRouteContext = undefined; this.lastFindingsRoute = findingsRoute();
    this.workbench?.suspend();
    this.areaIndex.select(path); this.scopeRevision++; this.scopeAcknowledged = false; this.pendingTool = undefined;
    this.noteQuery = ""; this.noteLimit = 80;
    this.knowledgeConfirmation = undefined; this.authoring?.cancelConfirmation();
    this.semanticSetup = undefined; this.deepSetup = undefined; this.connectConfirmation = undefined; this.connectResult = undefined;
    if (this.route.page === "recall") this.leaveRecall();
    this.render();
  }

  private wakeAt(dueAt: number): void {
    // A deadline crossed during rendering still gets a wakeup; long delays are bounded and rechecked.
    this.dueWindow = this.contentEl.ownerDocument.defaultView ?? window;
    this.dueWakeup = this.dueWindow.setTimeout(() => this.render(), Math.max(0, Math.min(dueAt - Date.now(), 2_147_483_647)));
  }

  private async resumeReview(recall: RecallProductPort) {
    const view = VeynrelHealthView.recallViews.get(recall) ?? this;
    if (view.route.page !== "recall") view.navigate({ page: "recall" });
    if (view !== this) await this.app.workspace.revealLeaf(view.leaf);
  }

  private compareCards() {
    this.navigate({ page: "recall" });
    const panel = this.body?.querySelector<HTMLDetailsElement>('[data-recall-panel="library"]');
    if (panel) {
      panel.dataset.compare = "true";
      panel.open = true;
      panel.querySelector("summary")?.focus();
    }
  }

  async reviewNote(path: string): Promise<void> {
    const recall = this.recall;
    if (!recall?.setScope) return;
    if (recall.getSnapshot().session) return this.resumeReview(recall);
    if (this.route.page !== "recall") this.navigate({ page: "recall" });
    const route = this.route;
    const current = () => this.route === route && route.page === "recall" &&
      VeynrelHealthView.recallViews.get(recall) === this &&
      (this.areaIndex?.selection.kind === "all" || this.scopeAcknowledged);
    if (!current()) return;
    await recall.initialize();
    const available = () => {
      if (!current()) return false;
      const s = recall.getSnapshot();
      return s.loadState === "ready" && !s.session && !s.refreshing && !s.ingesting &&
        !s.reviewSaving && !s.recovering && !s.confirmingRecovery && !s.confirmedRecovery;
    };
    if (!available() || await recall.refreshNote(path) !== "updated" || !available()) return;
    recall.setScope({ path });
    const state = recall.getSnapshot();
    const plan = recall.studyPlan?.();
    if (state.scope?.path === path && state.summary?.due && (!plan || plan.available)) await recall.startSession(plan?.available);
  }

  /** Transient product navigation only; never persisted and never starts analysis. */
  openInstructions(recall=false):void { this.navigate({page:"instructions"});if(recall)this.instructions?.selectRecall(); }
  openPortrait(): void { this.navigate({ page: "portrait" }); }
  openReviewVault(): void { this.navigate({ page: "discover" }); }

  private semanticScope(): SemanticMapScope {
    const scope = this.areaIndex!, selection = scope.selection;
    return { id: selection.kind === "all" ? "all" : `folder:${selection.path}`, revision: this.scopeRevision,
      paths: scope.snapshot.paths.filter(path => includesScope(selection, path)) };
  }
  openSemanticEntry(intent: SemanticIntent, sourcePath?: string): void {
    // Older embedders without a Pair Review host retain their standalone read-only owners.
    if (!this.workbenchHost) {
      this.navigate({ page: intent === "neighborhood" || intent === "similar" ? "semantic-neighborhood" : intent === "opportunities" ? "connection-opportunities" : intent === "focus" ? "semantic-map" : "discover" });
      return;
    }
    if (!this.areaIndex) return;
    this.navigate({ page: "semantic-scenario", entry: { intent, sourcePath, scope: this.semanticScope(), returnTo: "semantic" } });
  }
  private navigate(route: VeynrelHealthRoute, acknowledgeScope = false, pause = false): void {
    if(!["home","health","findings","tools","material-inbox","classify","instructions","vault-rules"].includes(route.page)){this.startInstructions=false;this.areaIndex?.activate();}
    if (!this.body || healthRecoveryScope(this.controller.getState())) return;
    const freshHome = this.initialViewport && this.route.page === "home" && !this.routeContexts.size;
    this.initialViewport = false;
    if (["home", "findings"].includes(this.route.page) && !this.body.querySelector('[data-health-action="scope-continue"]')) {
      const active = this.contentEl.ownerDocument.activeElement;
      this.routeContexts.set(JSON.stringify(this.route), { scroll: freshHome ? 0 : this.contentEl.scrollTop,
        focus: active && this.contentEl.contains(active) ? active.getAttribute("data-health-action") : null,
        disclosures: new Map(Array.from(this.body.querySelectorAll<HTMLDetailsElement>("details[data-health-disclosure]")).map(d => [d.getAttribute("data-health-disclosure")!, d.open])),
        paths: this.expandedPaths, snooze: this.expandedSnooze });
    }
    if (this.route.page === "findings") this.lastFindingsRoute = { ...this.route };
    this.restoreSearch = false;
    const restoreKey = JSON.stringify(route);
    const context = this.routeContexts.get(restoreKey);
    if (this.route.page === "semantic-scenario") this.scenario?.suspend();
    if (this.route.page === "discover" && route.page !== "discover") this.workbench?.suspend();
    if (this.route.page === "recall") this.leaveRecall(pause);
    if (route.page === "recall" && this.recall) {
      const owner = VeynrelHealthView.recallViews.get(this.recall);
      if (owner && owner !== this) owner.navigate({ page: "health" });
      VeynrelHealthView.recallViews.set(this.recall, this);
    }
    this.semanticSetup = undefined;
    this.deepSetup = undefined;
    this.knowledgeConfirmation = undefined;
    this.connectSetup = undefined; this.connectConfirmation = undefined; this.connectResult = undefined;
    this.scopeAcknowledged = acknowledgeScope; this.pendingTool = undefined; this.shellState.menuOpen = false;
    this.batchRun?.dispose();this.batchRun=undefined;
    if(!["material-inbox","vault-rules"].includes(route.page)){this.incoming?.dispose();this.incoming=undefined;}
    if(this.route.page==="classify" && route.page!=="classify")this.classifier?.suspend();
    if(!["classify","vault-rules","tools"].includes(route.page)){this.classifier?.dispose();this.classifier=undefined;}
    if(this.route.page==="vault-rules" && route.page!=="vault-rules"){this.rulesView?.dispose();this.rulesView=undefined;}
    if (this.route.page==="instructions" && route.page!=="instructions"){this.instructions?.dispose();this.instructions=undefined;}
    if (this.route.page === "portrait" && route.page !== "portrait") { this.portrait?.dispose(); this.portrait = undefined; }
    this.toolSelection = route.page === "tools" && this.route.page === "portrait" ? { selected: "tools-portrait" } : {};
    // Leaving Recall can synchronously render the outgoing route. Only the
    // destination may consume its saved keyboard and viewport position.
    this.restoreRouteContext = restoreKey;
    this.route = route; this.expandedPaths = context?.paths ?? false; this.expandedSnooze = context?.snooze ?? false;
    this.changingProfile = false; this.navigationMessage = undefined;
    this.findingMutationErrorRoute = undefined;
    this.focusDestination = route.page === "findings" && route.selectedFindingId ? "detail" : "heading";
    if (!freshHome) this.contentEl.scrollTop = 0;
    if (route.page === "process") this.processingClusters = "loading";
    this.render();
    if (route.page === "process") void this.refreshProcessing(route);
    if (route.page === "recall" && this.recall && this.areaIndex?.selection.kind === "all") {
      void this.recall.initialize();
    }
  }

  private async refreshProcessing(route: VeynrelHealthRoute): Promise<void> {
    if (!this.body || this.route !== route || route.page !== "process") return;
    const revision = ++this.processingRevision, epoch = this.epoch;
    let status: ProcessingClusters;
    try { status = this.tools.savedMocClusterCount ? await this.tools.savedMocClusterCount() : "error"; }
    catch { status = "error"; }
    if (this.body && this.route === route && this.epoch === epoch && this.processingRevision === revision) {
      this.processingClusters = status; this.render();
    }
  }

  private async launchTool(action: VeynrelToolAction, route: VeynrelHealthRoute, acknowledged = false): Promise<void> {
    if (!this.body || this.route !== route || !["tools", "health", "findings", "topology", "process", "history"].includes(route.page) || healthRecoveryScope(this.controller.getState())) return;
    if (this.areaIndex?.selection.kind === "folder" && !acknowledged && !this.scopeAcknowledged) {
      this.pendingTool = action; this.render(); return;
    }
    const epoch = this.epoch, scopeRevision = this.scopeRevision;
    if (this.navigationMessage) { this.navigationMessage = undefined; this.render(); }
    if(action==="openTagTaxonomy" && this.tools.mountVaultRules){this.openRules();return;}
    try { await this.tools[action](); }
    catch {
      // Workflow UI owns detailed results. A failed launcher never exposes raw errors.
      if (this.epoch === epoch && this.route === route && this.scopeRevision === scopeRevision) {
        this.navigationMessage = t("@tools.launch-failed"); this.render();
      }
    }
  }

  private settingsAction(action: ProductSettingsAction): void {
    if (!this.body || healthRecoveryScope(this.controller.getState())) return;
    if (action === "connect") this.navigate({ page: "connect" });
    else if (action === "semantic") this.semanticAction("change");
    else if (this.deep && !this.deep.getSnapshot().busy && !this.controller.getState().busy) this.openDeepSetup();
  }

  private leaveRecall(pause = false): void {
    this.authoring?.cancelConfirmation();
    this.cleanupRecall?.(); this.cleanupRecall = undefined; this.recallFocusKey = undefined;
    if (this.dueWakeup !== undefined) this.dueWindow?.clearTimeout(this.dueWakeup);
    this.dueWakeup = undefined;
    if (pause) return;
    this.pausedAnswer = undefined;
    if (this.recall && VeynrelHealthView.recallViews.get(this.recall) === this) {
      VeynrelHealthView.recallViews.delete(this.recall);
      this.recall.endSession();
    }
  }

  private renderSemantic(surface: HTMLElement): void {
    const semantic = this.semantic;
    if (!semantic) return;
    renderSemanticIntelligence(surface, semantic.getSnapshot(), this.semanticSetup, {
      action: (action) => this.semanticAction(action),
      choose: (mode) => {
        if (semantic.getSnapshot().busy) return;
        this.semanticSetup = { step: "form", draft: semantic.createDraft(mode) }; this.render();
      },
      edit: (field, value) => {
        if (this.semanticSetup?.step === "form" && !semantic.getSnapshot().busy) this.semanticSetup.draft[field] = value;
      },
      connect: () => { void this.connectSemantic(); },
      back: () => {
        if (semantic.getSnapshot().busy) return;
        this.semanticSetup = undefined; this.focusDestination = "heading"; this.render();
      },
    });
  }

  private openSemanticSetup(): void {
    this.deepSetup = undefined;
    this.knowledgeConfirmation = undefined;
    this.route = { page: "settings" }; this.scopeAcknowledged = false; this.pendingTool = undefined; this.semanticSetup = { step: "choose" };
    this.changingProfile = false; this.navigationMessage = undefined;
    this.focusDestination = "heading"; this.render();
  }

  private openDeepSetup(): void {
    this.semanticSetup = undefined; this.knowledgeConfirmation = undefined;
    this.route = { page: "settings" }; this.scopeAcknowledged = false; this.pendingTool = undefined; this.deepSetup = { step: "choose" };
    this.changingProfile = false; this.navigationMessage = undefined;
    this.focusDestination = "heading"; this.render();
  }

  private semanticAction(action: DiscoverAction): void {
    const semantic = this.semantic;
    if (!semantic || semantic.getSnapshot().busy) return;
    if (action === "enable" || action === "change") {
      this.openSemanticSetup();
    } else if (action === "check") void semantic.checkCurrentSetup();
    else if (action === "build") void semantic.buildIndex();
    else if (action === "rebuild") void semantic.rebuildIndex();
    else if (action === "search") semantic.openSearch();
    else if (action === "related") semantic.openSimilarNotes();
    else if (action === "semantic-duplicates") {
      if (semantic.getSnapshot().state === "ready" && !this.controller.getState().busy) {
        this.navigationMessage = undefined;
        void this.controller.runSemanticScan();
      }
    }
    else semantic.openPotentialDuplicates();
  }

  private async connectSemantic(): Promise<void> {
    const setup = this.semanticSetup; const epoch = this.epoch;
    if (!this.semantic || setup?.step !== "form" || this.semantic.getSnapshot().busy) return;
    const result = await this.semantic.connect({ ...setup.draft });
    if (epoch !== this.epoch || this.semanticSetup !== setup) return;
    this.semanticSetup = result.ok ? { step: "connected", dimensions: result.dimensions } : { ...setup, result };
    this.focusDestination = "heading"; this.render();
  }

  private renderDeep(surface: HTMLElement): void {
    const deep = this.deep;
    if (!deep) return;
    renderDeepIntelligence(surface, deep.getSnapshot(), deep.getProviders(), this.deepSetup, {
      action: (action) => {
        if (deep.getSnapshot().busy || this.controller.getState().busy) return;
        if (action === "knowledge") {
          if (!canCheckKnowledge(deep.getSnapshot())) return;
          this.knowledgeConfirmation = this.controller.getKnowledgeConsent();
          if (!this.knowledgeConfirmation) return;
          this.focusDestination = "knowledge-confirmation"; this.render(); return;
        }
        this.knowledgeConfirmation = undefined;
        if (action === "check") { void deep.checkCurrentSetup(); return; }
        this.openDeepSetup();
      },
      choose: (provider) => {
        if (deep.getSnapshot().busy) return;
        this.deepSetup = { step: "form", draft: deep.createDraft(provider) }; this.render();
      },
      edit: (field, value) => {
        if (this.deepSetup?.step === "form" && !deep.getSnapshot().busy) {
          this.deepSetup.draft[field] = value; this.deepSetup.result = undefined;
        }
      },
      connect: () => { void this.connectDeep(); },
      back: () => { this.deepSetup = undefined; this.focusDestination = "heading"; this.render(); },
      startKnowledge: () => {
        if (!this.knowledgeConfirmation || this.controller.getState().busy || !canCheckKnowledge(deep.getSnapshot())) return;
        const consent = this.knowledgeConfirmation;
        this.knowledgeConfirmation = undefined; this.navigationMessage = undefined;
        void this.controller.runDeepScan(consent);
      },
      cancelKnowledge: () => this.controller.cancelDeepScan(),
      dismissConfirmation: () => { this.knowledgeConfirmation = undefined; this.focusDestination = "heading"; this.render(); },
    }, { consent: this.knowledgeConfirmation, available: Boolean(this.controller.getKnowledgeConsent()), running: Boolean(this.controller.getState().deepScanRunning),
      busy: this.controller.getState().busy, status: knowledgeScanStatus(this.controller.getState()), progress: this.controller.getState().deepProgress }, this.route.page === "settings");
    const progress = this.controller.getState().deepProgress;
    const elapsed = surface.querySelector<HTMLElement>("[data-knowledge-elapsed]");
    if (progress && elapsed) {
      // Presentation clock only: no polling, progress increments, state writes or provider work.
      this.knowledgeElapsedTimer = window.setInterval(() => elapsed.setText(knowledgeElapsed(progress.startedAt)), 1000);
    }
  }

  private clearKnowledgeElapsedTimer(): void {
    if (this.knowledgeElapsedTimer !== undefined) window.clearInterval(this.knowledgeElapsedTimer);
    this.knowledgeElapsedTimer = undefined;
  }

  private async connectDeep(): Promise<void> {
    const setup = this.deepSetup; const epoch = this.epoch;
    if (!this.deep || setup?.step !== "form" || this.deep.getSnapshot().busy) return;
    setup.result = undefined;
    const result = await this.deep.connect(setup.draft);
    if (epoch !== this.epoch || this.deepSetup !== setup) return;
    this.deepSetup = result.ok ? undefined : { ...setup, result };
    this.focusDestination = "heading"; this.render();
  }

  private renderConnect(surface: HTMLElement): void {
    const connect = this.connect;
    if (!connect) return;
    renderConnect(surface, connect.getSnapshot(), this.connectSetup, this.connectConfirmation, this.connectResult, {
      setup: () => {
        if (connect.getSnapshot().busy) return;
        this.connectSetup = { step: "choose" }; this.connectConfirmation = undefined; this.connectResult = undefined;
        this.focusDestination = "heading"; this.render();
      },
      choose: (mode) => {
        if (connect.getSnapshot().busy) return;
        this.connectSetup = { step: "form", draft: connect.createDraft(mode) }; this.render();
      },
      edit: (field, value) => {
        if (this.connectSetup?.step !== "form" || connect.getSnapshot().busy) return;
        const draft = this.connectSetup.draft;
        if (field === "endpoint" && draft.endpoint !== value) {
          draft.token = "";
          const password = this.body?.querySelector<HTMLInputElement>('[data-health-action="connect-field-token"]');
          if (password) password.value = "";
        }
        draft[field] = value; this.connectSetup.result = undefined;
      },
      connect: () => { void this.connectCompanion(); },
      back: () => { this.connectSetup = undefined; this.focusDestination = "heading"; this.render(); },
      check: () => { void this.connectAction(() => connect.check()); },
      requestSync: () => {
        this.connectConfirmation = connect.createSyncConfirmation(); this.connectResult = undefined;
        this.focusDestination = "connect-confirmation"; this.render();
      },
      confirmSync: () => {
        const confirmation = this.connectConfirmation;
        if (!confirmation || this.route.page !== "connect") return;
        this.connectConfirmation = undefined;
        void this.connectAction(() => connect.sync(confirmation));
      },
      cancelSync: () => { this.connectConfirmation = undefined; this.focusDestination = "heading"; this.render(); },
      disable: () => { this.connectConfirmation = undefined; void this.connectAction(() => connect.disable()); },
      review: () => connect.openProposalReview(),
      discover: () => this.navigate({ page: "discover" }),
    });
  }

  private async connectCompanion(): Promise<void> {
    const setup = this.connectSetup; const epoch = this.epoch;
    if (!this.connect || setup?.step !== "form" || this.connect.getSnapshot().busy) return;
    setup.result = undefined;
    const result = await this.connect.connect(setup.draft);
    if (epoch !== this.epoch || this.connectSetup !== setup) return;
    this.connectSetup = result.ok ? undefined : { ...setup, result };
    this.focusDestination = "heading"; this.render();
  }

  private async connectAction(action: () => Promise<ConnectResult>): Promise<void> {
    const route = this.route; const epoch = this.epoch;
    this.connectResult = undefined;
    const result = await action();
    if (epoch !== this.epoch || this.route !== route) return;
    this.connectResult = result;
    this.render();
  }

  private async mutateFinding(id: string, update: () => Promise<boolean>): Promise<void> {
    const route = this.route;
    if (route.page !== "findings" || route.selectedFindingId !== id || this.controller.getState().busy) return;
    this.navigationMessage = undefined; this.findingMutationErrorRoute = undefined;
    const success = await update();
    // Route identity also rejects late failures after leaving and returning to the same Finding.
    if (!success && this.route === route && !this.controller.getState().busy) {
      this.findingMutationErrorRoute = route;
      this.render();
    }
  }

  private async savePreferences(update: Partial<HealthPreferences>): Promise<void> {
    const epoch = this.epoch;
    this.navigationMessage = undefined;
    if (await this.controller.updatePreferences(update) && epoch === this.epoch) {
      this.changingProfile = false;
      this.render();
    }
  }

  private async openNote(path: string | undefined): Promise<void> {
    const epoch = this.epoch;
    const opened = await openHealthNote(this.app, path);
    if (!opened && epoch === this.epoch) { this.navigationMessage = t("@health.note-unavailable"); this.render(); }
  }
  private async openPair(left: string, right: string): Promise<void> {
    const epoch = this.epoch;
    if (!await openHealthNotePair(this.app, left, right) && epoch === this.epoch) { this.navigationMessage = t("@health.note-unavailable"); this.render(); }
  }
}
