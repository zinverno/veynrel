import { protectedMarkdownContent } from "./utils/protectedMarkdown";
import { BatchCoordinator } from "./batch/coordinator";
import { BatchRunModal, mountBatchHistory } from "./batch/view";
import { safeNote, type Operation } from "./batch/ledger";
import { label as batchLabel, title as batchTitle } from "./instructions/catalog";
import { stageMessages } from "./instructions/stageMessages";
import { VaultRulesView } from "./consolidation/vaultRulesView";
import { setOrganizationScope, notifyInstructionScope } from "./utils/knowledgeScope";
import { serviceMarker } from "./consolidation/routingVault";
import { InstructionView } from "./instructions/view";
import { PromptRegistry, registryFor, instructionPath, type PromptTicket } from "./instructions/registry";
import { batchIds, editRoles, systemWith, type Workflow } from "./instructions/catalog";
import { FloatingActions, floatingPreferences, type FloatingPreferences } from "./floating/floatingPanel";
import { FloatingRecallModal, StyleModal } from "./floating/actionModals";
import { ToolExplanationModal } from "./health/ui/toolExplanationModal";
import { orgText } from "./consolidation/organizationView";
import { RegistryEditModal } from "./consolidation/registryEditModal";
import { ObsidianRegistry } from "./consolidation/obsidianRegistry";
import { LocalNoteModal, LocalNotePicker } from "./consolidation/localNoteModal";
import { ObsidianLocalNote } from "./consolidation/obsidianLocalNote";
import { obsidianSafeApplyPort } from "./consolidation/obsidianSafeApply";
import type { TaxonomyInventory } from "./consolidation/taxonomyScan";
import { DEFAULT_GENERATION_OPTIONS, generateRecall } from "./recallAuthoring";
import type { RecallGenerationOptions } from "./recallAuthoring";
import { AtomizationPicker, GenerativeAtomizationModal } from "./atomization/generativeModal";
import { sanitizeFileName, noteToWikiLink } from "./utils/noteNames";
import { MocPreparationModal, prepareMocs, canWriteMoc, sealMoc, type MocPreparation } from "./mocPreparation";
import { registerReviewDecisions, reviewDecisions } from "./consolidation/reviewDecisions";
import { createSafeApplyService } from "./consolidation/obsidianSafeApply";
import type { SafeApplyService } from "./consolidation/safeApply";
import { OperationHistoryModal } from "./consolidation/safeApplyModal";
import { auditModeViewModel } from "./deep/auditModeViewModel";
import { mergeDecisionsSettings } from "./decisions/types";
import { mergeRerankSettings } from "./rerank/types";
import { collectDeepAuditFiles } from "./deep/deepScope";
import { SemanticGlobalMapController } from "./semantic/product/semanticGlobalMapController";
import { t as tr, setLanguage, dateLocale } from "./i18n";
import {
  Plugin,
  Notice,
  Editor,
  Modal,
  Menu,
  App,
  MarkdownView,
  TFile,
  Setting,
  ButtonComponent,
  setIcon,
  normalizePath,
  CachedMetadata,
  Component,
} from "obsidian";
import {
  AIHubSettingTab,
  AIHubSettings,
  DEFAULT_SETTINGS,
  InsertionType,
} from "./settings";
import { PROVIDER_PROFILES } from "./constants";
import { validateSettings, callOpenRouter, streamOpenRouter, testConnection } from "./api";
import { LocalLinkModal } from "./consolidation/localLinkModal";
import { studioFeatures } from "./studio/features";
import type { StudioWorkspace } from "./studio/registerStudio";
import {
  SELECTION_INSERTION_OPTIONS,
  INSERTION_OPTIONS,
  INSERTION_LABELS,
  INSERTION_ICONS,
  BATCH_PRESETS,
  BatchPreset,
  VAULT_SNAPSHOT_MAX_CHARS,
  STREAM_CONTEXT_MAX_CHARS,
  BATCH_DELAY_MS,
  MAX_TOKENS_STREAM,
  MAX_TOKENS_AUDIT,
  MAX_TOKENS_DATAVIEW,
  MAX_TOKENS_BATCH,
} from "./constants";
import {
  DeepAuditEngine,
  DeepAuditProgressModal,
  FinalAuditReport,
  DeepAuditConfig,
  SingleAuditEngine,
  SingleAuditProgressModal,
  SingleAuditReport,
} from "./deepAudit";
import { NoteIndexManager } from "./noteIndex";
import { RecallAuthoringAdapter } from "./recallAuthoring";
import { mergeEmbeddingSettings } from "./embeddings/types";
import type { EmbeddingSettings, StoredEmbeddingSettings } from "./embeddings/types";
import {
  isVaultId,
  mergeCompanionSettings,
} from "./companionSync";
import type { CompanionSettings, StoredCompanionSettings } from "./companionSync";
import { ObsidianSemanticController } from "./semantic";
import { RelationshipSession, readRelationshipPair } from "./consolidation/relationshipSession";
import { parseTaxonomyProfile, requireTaxonomyProfile, TaxonomyError } from "./consolidation/taxonomyProfile";
import type { TagTaxonomyProfile, TaxonomyProfilePort } from "./consolidation/taxonomyProfile";
import { TagRecommendationSession } from "./consolidation/tagRecommendationSession";
import { TAG_LIMITS, TAG_OPTIONS, TagRecommendationError } from "./consolidation/tagRecommendationContract";
import { readSavedNote } from "./consolidation/savedNote";
import { isCanonicalMarkdownPath } from "./chunking/reconstructChunks";
import { OrganizationRegistry } from "./consolidation/organizationRegistry";
import { organizationPreferences, OrganizationError } from "./consolidation/organizationProfile";
import type { OrganizationPreferences } from "./consolidation/organizationProfile";
import { TagTaxonomyModal } from "./consolidation/taxonomyModal";
import { createWorkbenchMetadata } from "./consolidation/workbenchMetadata";
import { HealthPreferencesController, mergeHealthPreferences } from "./health/preferences";
import type { HealthPreferences } from "./health/preferences";
import type { VeynrelToolsPort } from "./health/toolsPort";
import { SemanticIntelligenceController } from "./semantic/product/semanticIntelligenceController";
import { SemanticNeighborhoodController } from "./semantic/product/semanticNeighborhoodController";
import { SemanticHealthAnalysisAdapter } from "./semantic/health/semanticHealthAnalysisAdapter";
import { captureEditorSource } from "./floating/editorSource";
import { InboxCoordinator } from "./inbox/coordinator";
import { OrganizationModal } from "./organizationApply/view";
import { inboxInput } from "./organizationApply/plan";
import { OrganizationApply } from "./organizationApply/service";
import { InboxView } from "./inbox/view";
import { MaterialView } from "./classification/view";
import { MaterialSession } from "./classification/session";
import type { SemanticSettingsPort } from "./semantic/product/semanticSettingsPort";
import { DeepIntelligenceController } from "./deep/product/deepIntelligenceController";
import { DeepHealthAnalysisAdapter, deepKnowledgeSettingsSnapshot } from "./deep/health/deepHealthAnalysisAdapter";
import type { DeepKnowledgeConfiguration, DeepKnowledgeSettings } from "./deep/health/deepHealthAnalysisAdapter";
import { languageModelSettingsSnapshot, sameLanguageModelConnection } from "./deep/product/languageModelSettingsPort";
import type { LanguageModelSettingsPort, LanguageModelSettingsSnapshot } from "./deep/product/languageModelSettingsPort";

import { ConnectController } from "./connect/product/connectController";
import type { CompanionSettingsPort, CompanionSettingsUpdate } from "./connect/product/companionSettingsPort";
import { companionConfigurationSignature } from "./connect/product/companionSettingsPort";
import { CompanionClient } from "./companionSync/client";
import { ProposalApplication } from "./proposals/application";
import { ObsidianProposalVault } from "./proposals/obsidianVault";
import { ProposalReviewModal } from "./proposals/reviewModal";

type Mode = "simple" | "selection" | "vault";

interface VaultAuditStats {
  total: number;
  withTags: number;
  orphaned: number;
  folderDistribution: Record<string, number>;
  tagUsage: Record<string, number>;
}

export default class AIHubPlugin extends Plugin {
  private incoming?:InboxCoordinator;
  private materialSession(changed:(expired:boolean)=>void) {
    return new MaterialSession(this.app,this.getOrganizationRegistry(),registryFor(this.app)!,this.getLanguageModelSettingsPort(),()=>this.getSemanticController().classificationContext(),changed);
  }
  getInbox():InboxCoordinator {
    if(!this.incoming){
      this.incoming=new InboxCoordinator(this.app,this.getOrganizationRegistry(),(changed)=>this.materialSession(changed ?? (()=>{})),this.app.vault.configDir+"/plugins/"+this.manifest.id+"/inbox",()=>this.safeApply!.organization!.inboxOutcomes());
      this.register(this.getLanguageModelSettingsPort().subscribe(()=>this.incoming?.invalidateProposals()));
      this.register(registryFor(this.app)!.subscribe(id=>{if(id==="material-classify")this.incoming?.invalidateProposals();}));
      this.register(()=>{this.incoming?.dispose();this.incoming=undefined;});
    }
    return this.incoming;
  }
  settings: AIHubSettings;
  private settingsSave: Promise<void> = Promise.resolve();
  private committedSettings?: AIHubSettings;
  private readonly taxonomyProfileListeners = new Set<() => void>();
  private readonly languageModelListeners = new Set<() => void>();
  private readonly companionListeners = new Set<() => void>();
  private companionConfiguration?: string;
  private committedDeepKnowledge?: DeepKnowledgeSettings;
  private deepKnowledgeConfigurationRevision = 0;
  lastPrompt = "";
  private noteIndexPromise: Promise<NoteIndexManager> | null = null;
  private atomizationTasks = new Map<TFile, Promise<void>>();
  private atomizationModals = new Set<GenerativeAtomizationModal>();
  private atomizationPicker?: AtomizationPicker;
  batch!: BatchCoordinator;
  private recallAuthoring?: RecallAuthoringAdapter;
  private floating?: FloatingActions;
  private semanticIntelligence?: SemanticIntelligenceController;
  private semanticController!: ObsidianSemanticController;
  private proposalApplication: { signature: string; value: ProposalApplication } | null = null;
  private safeApply?: SafeApplyService;
  private studio?: StudioWorkspace;
  private mocTask?: Promise<void>;
  private mocModal?: MocPreparationModal;
  private mocEpoch = 0;
  private organizationRegistry?: OrganizationRegistry;
  private readonly taxonomyModals = new Set<TagTaxonomyModal>();

  getSemanticController(): ObsidianSemanticController {
    return this.semanticController;
  }

  reconcileSemanticSettings(): void {
    // An earlier callback may finish while a newer Advanced edit is still saving.
    if (this.committedSettings && JSON.stringify(this.settings.semantic) === JSON.stringify(this.committedSettings.semantic)) {
      this.semanticController.notifySettingsChanged();
    }
  }

  getToolsPort(): VeynrelToolsPort {
    return {
      openAskVault: () => this.semanticController.openAskVault(),
      openSettings: () => {
        const settings = (this.app as typeof this.app & { setting?: { open(): void; openTabById(id: string): void } }).setting;
        if (settings) { settings.open(); settings.openTabById(this.manifest.id); }
      },
      ...(studioFeatures.enabled ? { openStudioNote: (path: string) => { void this.studio?.openNote?.(path); } } : {}),
      openLocalLink: paths => { if (this.safeApply) new LocalLinkModal(this.app, paths, this.safeApply).open(); },
      openAtomization: path => {
        if (path !== undefined) { const file = this.app.vault.getFileByPath(path); if (file?.extension === "md") void this.atomizeNote(file); return; }
        this.atomizationPicker?.close();
        this.atomizationPicker = new AtomizationPicker(this.app, file => { void this.atomizeNote(file); });
        this.atomizationPicker.open();
      },
      openDeepAudit: () => this.openAuditModeModal(),
      generateMocs: () => this.generateMOCsFromClusters(),
      captureClassifySelection:()=>{
        const leaf=this.app.workspace.getActiveViewOfType(MarkdownView)?.leaf;
        if(!leaf || !(leaf.view instanceof MarkdownView) || !leaf.view.editor?.somethingSelected())return;
        let current=true;
        const source=captureEditorSource(this.app,leaf,leaf.view.containerEl.ownerDocument,()=>current);
        if(!source || source.ranges.length!==1)return;
        const changed=(file:{path:string},old?:string)=>{if(file===source.file || file.path===source.path || old===source.path)current=false;};
        const {vault,workspace}=this.app;
        const files=[vault.on("rename",changed),vault.on("modify",changed),vault.on("delete",changed)];
        const editor=workspace.on("editor-change",(_e,info)=>{if(info.file)changed(info.file);});
        return {source,release:()=>{workspace.offref(editor);for(const ref of files)vault.offref(ref);}};
      },
      inboxStatus: () => this.incoming?.overviewStatus ?? "idle",
      preparedMove: () => {
        // Only proposals already verified in the open workspace. Home never starts Inbox.
        const inbox = this.incoming, service = this.safeApply?.organization;
        if (!inbox || inbox.overviewStatus !== "ready" || !service || inbox.inventory.partial) return;
        for (const [path, record] of inbox.store.records) {
          if (!record.destination || record.destination === path || inbox.status(path) !== "ready") continue;
          const input = inboxInput(inbox, path);
          const current = () => this.incoming === inbox && this.safeApply?.organization === service;
          // Count occurrences in the host's resolved cache only. The review validates each edit.
          const resolved = this.app.metadataCache.resolvedLinks;
          let links = 0;
          for (const from in resolved) if (from !== path) links += resolved[from][path] ?? 0;
          return { path, destination: record.destination, links, open: refresh => {
            if (current()) new OrganizationModal(this.app, service, [input], undefined, current, () => {
              if (current()) void inbox.refresh().then(refresh, refresh);
            }, () => this.getToolsPort().openOperationHistory()).open();
          } };
        }
      },
      mountInbox:(parent,rules)=>new InboxView(parent,this.getInbox(),rules,this.safeApply?.organization),
      mountClassify:(parent,rules,back)=>new MaterialView(parent,changed=>this.materialSession(changed),rules,back,this.safeApply?.organization),
      mountVaultRules: parent => new VaultRulesView(this.app,parent,this.getOrganizationRegistry(),
        new ObsidianRegistry(this.app,obsidianSafeApplyPort(this.app),()=>this.getOrganizationRegistry()),this.safeApply!,
        ()=>this.getToolsPort().openTagTaxonomy(),()=>this.getToolsPort().openOperationHistory()),
      mountInstructions:(surface,leaf)=>new InstructionView(registryFor(this.app)!,surface,leaf),
      portraitRegistryPath: () => organizationPreferences(this.settings.organizationAudit).registryPath,
      savedMocClusterCount: async () => (await this.getIndex()).getClusters().length,
      batchHistory: {
        mount: (parent,back,id)=>mountBatchHistory(parent,this.batch,()=>new BatchProcessModal(this.app,this).open(),back,id),
        open: id => new BatchRunModal(this.app, this.batch, () => new BatchProcessModal(this.app,this).open(),id).open(),
        latest: async () => {
          const id=(await this.batch.ledger.ids()).sort().pop();
          if (!id) return;
          const h=await this.batch.ledger.header(id);
          return {id, label: (h.supplement ? batchLabel("Дополнить карточки","Supplement cards") : batchTitle(h.op)) + " · " + h.done + " / " + h.files};
        },
      },
      openBatchProcessing: () => new BatchProcessModal(this.app, this).open(),
      runLegacyVaultAudit: () => this.runVaultAudit(),
      openOperationHistory: () => { if (this.safeApply) new OperationHistoryModal(this.app, this.safeApply).open(); },
      openLocalTag: path => this.openLocalTag(undefined, [], path),
      openLocalNoteRepair: path => this.openLocalNoteAction(path, "repair_wikilink"),
      openTagTaxonomy: (scope = { kind: "all" }, findings = []) => {
        const modal = new TagTaxonomyModal(this.app, this.getTaxonomyProfilePort(), () => { this.taxonomyModals.delete(modal); }, inventory =>
          new TagRecommendationSession({
            registry: registryFor(this.app),
            allowed: () => !this.getOrganizationRegistry().invalidPreferences && !this.getOrganizationRegistry().path,
            settings: this.getLanguageModelSettingsPort(), profile: this.getTaxonomyProfilePort(), inventory,
            read: async path => {
              if (!isCanonicalMarkdownPath(path)) throw new TagRecommendationError("source");
              const file = this.app.vault.getFileByPath(path);
              if (!file) throw new TagRecommendationError("source");
              if (file.stat.size > TAG_LIMITS.characters * 4) throw new TagRecommendationError("tooLarge");
              const note = await readSavedNote(this.app, path);
              if (note.state !== "ready") throw new TagRecommendationError("source");
              return note;
            },
            complete: (settings, system, user, signal) => callOpenRouter(settings, system, user, { ...TAG_OPTIONS, signal }),
          }), { scope, registry: this.getOrganizationRegistry(), findings, tagNote: (inventory, exclusions) => this.openLocalTag(inventory, exclusions),
            editRegistry: () => {
              if (this.safeApply) new RegistryEditModal(this.app, new ObsidianRegistry(this.app, obsidianSafeApplyPort(this.app), () => this.getOrganizationRegistry()),
                this.safeApply, () => { if (this.safeApply) new OperationHistoryModal(this.app, this.safeApply).open(); }).open();
            } });
        this.taxonomyModals.add(modal); modal.open();
      },
    };
  }

  /**
   * Единственный на плагин экземпляр индекса: загружается с диска один раз,
   * лениво. Кэширование промиса даёт single-flight — параллельные вызовы
   * получают тот же экземпляр и одну загрузку, поэтому нет двух менеджеров,
   * перезаписывающих note-index.json друг поверх друга.
   */
  getIndex(): Promise<NoteIndexManager> {
    if (!this.noteIndexPromise) {
      const mgr = new NoteIndexManager(this.app);
      this.noteIndexPromise = mgr.load().then(() => mgr);
    }
    return this.noteIndexPromise;
  }

  async onload() {
    try {
      await this.loadSettings();
      this.register(setOrganizationScope(this.app.vault,path=>{
        const prefs=this.settings.organizationAudit;
        if(this.organizationRegistry?.isManaged(path))return true;
        if(path && (path===prefs?.registryPath || Array.isArray(prefs?.retiredPaths) && prefs.retiredPaths.includes(path)))return true;
        const f=this.app.vault.getFileByPath?.(path);
        const fm = f && this.app.metadataCache?.getFileCache?.(f)?.frontmatter;
        return serviceMarker(fm?.["veynrel-service"]) || fm?.veynrel_prompt === 1;
      }));
      if(this.settings.organizationAudit?.registryPath || this.settings.organizationAudit?.retiredPaths?.length)this.getOrganizationRegistry().watch();
      new PromptRegistry(this.app, () => this.settings, (edit,guard) => {
        const save = this.settingsSave.then(async () => {
          const candidate = structuredClone(this.settings);
          edit(candidate);
          await this.persistSettings(candidate);
          try {guard();} catch (error) {await this.persistSettings(this.settings);throw error;}
          this.settings.workflowInstructions = candidate.workflowInstructions;
          if (candidate.recallPrompt === undefined) delete this.settings.recallPrompt;
          else this.settings.recallPrompt = candidate.recallPrompt;
        });
        this.settingsSave = save.catch(() => undefined);
        return save;
      }, this);
      this.register(registerReviewDecisions(this.app, this.manifest.id));
      setLanguage(this.settings.language ?? "auto");
      const { registerStudio } = await import("./studio/registerStudio");
      this.studio = registerStudio(this, this.getLanguageModelSettingsPort());
      this.safeApply = createSafeApplyService(this.app, this.manifest.id, () =>
        organizationPreferences(this.settings.organizationAudit).registryPath ? [organizationPreferences(this.settings.organizationAudit).registryPath!] : [], () => ({ profile: this.settings.tagTaxonomyProfile, registryPath: organizationPreferences(this.settings.organizationAudit).registryPath }), () => this.getOrganizationRegistry());
      this.safeApply.attachOrganization(gate=>new OrganizationApply(this.app,this.manifest.id,()=>this.getOrganizationRegistry(),gate));
      this.safeApply.organization!.resumeInputs=async paths=>{
        const inbox=this.getInbox();await inbox.refresh();
        return paths.map(path=>inboxInput(inbox,path));
      };
      this.register(() => this.safeApply?.dispose());
      this.addCommand({ id: "consolidation-operation-history", name: tr("@ux.historyCommand"), callback: () => {
        if (this.safeApply) new OperationHistoryModal(this.app, this.safeApply).open();
      } });
      this.semanticController = new ObsidianSemanticController(this, {
        safeApply: this.safeApply,
        relationshipSession: paths => new RelationshipSession({
          registry: registryFor(this.app),
          settings: this.getLanguageModelSettingsPort(), read: () => readRelationshipPair(this.app, paths),
          complete: (settings, system, user, signal, options) => callOpenRouter(settings, system, user, { ...options, signal }),
        }),
      });
      this.semanticController.registerCommands();
      this.addCommand({ id: "review-ai-change-proposals", name: "Review AI change proposals", callback: () => this.openProposalReview() });
      this.semanticController.registerAutomaticSync();
      this.register(() => void this.semanticController.dispose());
      this.register(() => { this.mocEpoch++; this.mocModal?.close(); });
      this.register(() => { this.atomizationPicker?.close(); for (const modal of this.atomizationModals) modal.dispose(); });
      this.register(() => { for (const modal of this.taxonomyModals) modal.close(); this.organizationRegistry?.dispose(); });

      const { registerHealth } = await import("./health/obsidian/registerHealth");
      const deep = new DeepIntelligenceController(this.getLanguageModelSettingsPort(), {
        test: async (settings) => { await testConnection({ ...this.settings, ...settings }); },
      });
      this.register(() => deep.dispose());
      const connect = new ConnectController(this.getCompanionSettingsPort(), {
        getStatus: () => this.semanticController.getCompanionStatus(),
        subscribeStatus: (listener) => {
          const companion = this.semanticController.subscribeCompanionStatus(listener);
          const semantic = this.semanticController.subscribeStatus(listener);
          return () => { companion(); semantic(); };
        },
        test: (settings, signal) => this.semanticController.rawTestCompanion(settings, signal, false),
        syncCurrent: (signal) => this.semanticController.rawSyncCompanion(signal),
        getSemanticMirrorState: () => ({ enabled: this.settings.semantic.enabled,
          cachedReady: this.semanticController.getCachedIndexState().kind === "ready" }),
        openProposalReview: () => this.openProposalReview(),
      });
      this.register(() => connect.dispose());
      this.semanticIntelligence = new SemanticIntelligenceController(this.getSemanticSettingsPort(), this.semanticController);
      const reviewNote = registerHealth(this, this.getToolsPort(),
        new HealthPreferencesController(() => this.settings.health, (health) => this.saveSettings(health)),
        this.semanticIntelligence,
        new SemanticHealthAnalysisAdapter(this.semanticController), deep,
        new DeepHealthAnalysisAdapter(this.app, () => this.getDeepKnowledgeConfiguration()), (recall) => {
          const authoring = new RecallAuthoringAdapter(this.app, this.getLanguageModelSettingsPort(), recall,
            (content, settings, options, prompt) => this.buildFlashcardsContent(content, prompt ?? tr("@flashcards_prompt"), { ...this.settings, ...settings }, options),
            { get: () => this.settings.recallPrompt ?? tr("@flashcards_prompt"), save: async prompt => {
              const registry=registryFor(this.app);
              if (!registry) throw Error("Instruction registry unavailable.");
              await registry.set(registry.ticket("recall",false),prompt===undefined ? undefined : {kind:"local",text:prompt},false);
            } }, undefined, (settings, system, user, signal) =>
              callOpenRouter(settings, system, user, { signal, temperature: 0, maxTokens: 16,
                timeoutMs: 30000, maxResponseBytes: 8192, requireFinishReason: true }));
          this.batch = new BatchCoordinator(this.app, this.manifest.id, () => this.getLanguageModelSettingsPort().get(), () => recall);
          this.register(() => this.batch.dispose());
          this.recallAuthoring = authoring;
          this.register(() => authoring.dispose());
          return authoring;
        }, connect, new SemanticNeighborhoodController(this.semanticController), new SemanticGlobalMapController(this.semanticController),
        { decisions: reviewDecisions(this.app), mount: (container, paths, completed) => this.semanticController.mountPairReview(container, paths, completed), localFacts: changed => this.semanticController.createReviewFacts(changed) },
        paths => createWorkbenchMetadata(this.app, paths, this.getTaxonomyProfilePort()));

      this.addCommand({
        id: "ai-hub-open-panel",
        name: tr("Открыть панель управления"),
        callback: () => new BatchProcessModal(this.app, this).open(),
      });

      this.addCommand({
        id: "ai-deep-vault-audit",
        name: tr("Глубокий аудит — выбор режима"),
        callback: () => {
          void this.openAuditModeModal();
        },
      });

      this.addCommand({
        id: "ai-simple-append",
        name: tr("AI: Простое дополнение"),
        editorCallback: (e) => {
          void this.runAIStream(e, "simple");
        },
      });

      this.addCommand({
        id: "ai-vault-append",
        name: tr("AI: Умное дополнение (Vault)"),
        editorCallback: (e) => {
          void this.runAIStream(e, "vault");
        },
      });

      this.addCommand({
        id: "ai-selection",
        name: tr("AI: Обработать выделение"),
        editorCheckCallback: (checking, e) => {
          if (!e.getSelection()?.trim()) return false;
          if (!checking) void this.runAIStream(e, "selection");
          return true;
        },
      });

      this.addCommand({
        id: "ai-dataview-generate",
        name: tr("AI: Создать Dataview"),
        editorCallback: (e) => {
          void this.generateDataview(e);
        },
      });

      this.addCommand({
        id: "ai-flashcards-note",
        name: tr("Сгенерировать флешкарты для текущей заметки"),
        editorCallback: (_e, view) => {
          if (view.file) void this.generateFlashcardsForNote(view.file);
        },
      });

      this.addCommand({
        id: "ai-vault-audit",
        name: tr("Проанализировать структуру хранилища"),
        callback: () => {
          void this.runVaultAudit();
        },
      });

      this.addCommand({
        id: "ai-batch-process",
        name: tr("AI: Массовый аудит"),
        callback: () => new BatchProcessModal(this.app, this).open(),
      });

      this.addCommand({
        id: "ai-generate-mocs",
        name: tr("Сгенерировать MOC из кластеров"),
        callback: () => {
          void this.generateMOCsFromClusters();
        },
      });

      this.addCommand({
        id: "ai-atomize-note",
        name: tr("Разбить заметку на атомарные"),
        editorCallback: (_e, view) => {
          if (view.file) void this.atomizeNote(view.file);
        },
      });

      const addReview = (menu: Menu, file: TFile | null) => {
        if (!file || !reviewNote(true, file)) return;
        const path = file.path;
        menu.addItem(item => item.setTitle(tr("@recall.reviewNote")).setIcon("gallery-vertical-end")
          .onClick(() => { if (file.path === path) reviewNote(false, file); }));
      };
      this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
        if (file instanceof TFile) addReview(menu, file);
      }));
      if (this.settings.showContextMenu) {
        this.registerEvent(
          this.app.workspace.on("editor-menu", (menu, editor, info) => {
            addReview(menu, info.file);
            this.addContextMenuItems(menu, editor, info.file);
          }),
        );
      }

      this.addCommand({ id: "veynrel-floating-actions", name: tr("@floating.command"), callback: () => { void this.setFloatingPreferences({ enabled: !this.settings.floatingActions?.enabled }); } });
      let floatingAlive = true;
      this.app.workspace.onLayoutReady(() => {
        if (!floatingAlive) return;
        this.floating = new FloatingActions(this.app, {
          preferences: () => floatingPreferences(this.settings.floatingActions),
          review: file => { reviewNote(false, file); },
          save: value => this.setFloatingPreferences(value),
          launch: (action, source, origin) => {
            if (!source.current()) return;
            let modal: Modal | undefined;
            const tools = this.getToolsPort();
            if (action === "style") modal = new StyleModal(this.app, source, this.getLanguageModelSettingsPort(), origin, () => tools.openSettings?.());
            else if (action === "recall" && this.recallAuthoring) modal = new FloatingRecallModal(this.app, source, this.recallAuthoring, this.getLanguageModelSettingsPort(), origin, () => tools.openSettings?.());
            else if (action === "search") {
              // Existing initialQuery submits immediately; the toolbar opens an editable, passive search.
              if (this.semanticIntelligence?.getSnapshot().state === "ready") this.semanticIntelligence.openSearch();
              else tools.openSettings?.();
            } else if (action === "tag" || action === "atomize") {
              modal = new ToolExplanationModal(this.app, {
                title: tr(action === "tag" ? "@floating.tag" : "@floating.atomize"), icon: action === "tag" ? "tag" : "split",
                description: tr(action === "tag" ? "@floating.tag-description" : "@floating.atomize-description"),
                material: `${source.path} · ${tr("@floating.whole")}`, effect: tr("@floating.owner-guarantees"),
              }, origin, () => { if (source.current()) { if (action === "tag") tools.openLocalTag?.(source.path); else tools.openAtomization(source.path); } });
            }
            if (modal) { modal.open(); if (modal.contentEl.ownerDocument !== source.document) modal.close(); }
            return modal;
          },
        });
      });
      this.register(() => { floatingAlive = false; this.floating?.dispose(); this.floating = undefined; });
      this.addSettingTab(new AIHubSettingTab(this.app, this));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(tr("❌ Ошибка загрузки Veynrel: {msg}", { msg }));
    }
  }
  async setFloatingPreferences(value: Partial<FloatingPreferences>): Promise<void> {
    this.settings.floatingActions = floatingPreferences({ ...this.settings.floatingActions, ...value });
    this.floating?.refresh();
    try { await this.saveSettings(); } catch { this.floating?.refresh(); new Notice(tr("@floating.save-failed")); }
  }
  async resetFloatingPosition(): Promise<void> {
    await this.setFloatingPreferences({ x: 1, y: 1 }); this.floating?.reset();
  }
  async loadSettings() {
    type StoredAIHubSettings = Omit<Partial<AIHubSettings>, "semantic" | "companion" | "health"> & {
      semantic?: StoredEmbeddingSettings;
      companion?: StoredCompanionSettings;
      health?: unknown;
    };
    const data = (await this.loadData()) as StoredAIHubSettings | null;
    const needsVaultId = !isVaultId(data?.companion?.vaultId);
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data, {
      semantic: mergeEmbeddingSettings(data?.semantic),
      rerank: mergeRerankSettings(data?.rerank),
      decisions: mergeDecisionsSettings(data?.decisions),
      companion: mergeCompanionSettings(data?.companion),
      health: mergeHealthPreferences(data?.health),
    });
    if (data?.organizationAudit !== undefined) {
      try { this.settings.organizationAudit = organizationPreferences(data.organizationAudit); } catch { /* Preserve the raw value; rules-dependent consumers fail closed until manual recovery. */ }
    }
    const taxonomy = parseTaxonomyProfile(data?.tagTaxonomyProfile);
    if (taxonomy) this.settings.tagTaxonomyProfile = taxonomy;
    else delete this.settings.tagTaxonomyProfile;

    // Миграция: если provider не задан — определяем по baseUrl
    if (!data?.provider && this.settings.baseUrl) {
      const url = this.settings.baseUrl.toLowerCase();
      if (url.includes("openrouter")) this.settings.provider = "openrouter";
      else if (url.includes("localhost") || url.includes("ollama"))
        this.settings.provider = "ollama";
      else if (url.includes("openai.com")) this.settings.provider = "openai";
      else if (url.includes("groq.com")) this.settings.provider = "groq";
      else this.settings.provider = "custom";
    }
    if (needsVaultId) await this.saveData(this.settings);
    this.committedSettings = structuredClone(this.settings);
    this.publishDeepKnowledgeSettings(this.settings);
    this.notifyLanguageModelSettingsChanged();
    this.notifyCompanionSettingsChanged();
  }

  getDeepKnowledgeConfiguration(): DeepKnowledgeConfiguration {
    if (!this.committedDeepKnowledge) throw new Error("Language model settings are not loaded.");
    return { settings: deepKnowledgeSettingsSnapshot(this.committedDeepKnowledge), revision: this.deepKnowledgeConfigurationRevision,
      current: JSON.stringify(deepKnowledgeSettingsSnapshot(this.settings)) === JSON.stringify(this.committedDeepKnowledge) };
  }

  private publishDeepKnowledgeSettings(settings: DeepKnowledgeSettings): void {
    const next = deepKnowledgeSettingsSnapshot(settings);
    if (JSON.stringify(next) !== JSON.stringify(this.committedDeepKnowledge)) this.deepKnowledgeConfigurationRevision++;
    this.committedDeepKnowledge = next;
  }

  getLanguageModelSettingsPort(): LanguageModelSettingsPort {
    return {
      get: () => languageModelSettingsSnapshot(this.settings),
      savedProfile: provider => {
        const profile = PROVIDER_PROFILES[provider];
        return { ...(this.settings.inactiveProviderProfiles?.[provider] ??
          { model: profile.defaultModel, baseUrl: profile.defaultBaseUrl, apiKey: "" }) };
      },
      update: async (next, expected) => {
        try { await this.saveSettings(undefined, undefined, undefined, { next, expected }); }
        catch { throw new Error("Could not save language model settings."); }
        return languageModelSettingsSnapshot(this.settings);
      },
      subscribe: (listener) => {
        this.languageModelListeners.add(listener);
        return () => { this.languageModelListeners.delete(listener); };
      },
    };
  }

  private openLocalTag(inventory?: TaxonomyInventory, exclusions: string[] = [], path?: string): void {
    if (this.getOrganizationRegistry().invalidPreferences) {
      new Notice(orgText("Organization settings are invalid. Open Organization audit for recovery information; no rules were reset.", "Настройки организации повреждены. Откройте аудит организации для сведений о восстановлении; правила не сброшены.")); return;
    }
    if (path !== undefined) { this.openLocalNoteAction(path, "add_inline_tag", inventory); return; }
    new LocalNotePicker(this.app, path => this.openLocalNoteAction(path, "add_inline_tag", inventory),
      [...exclusions, ...(organizationPreferences(this.settings.organizationAudit).registryPath ? [organizationPreferences(this.settings.organizationAudit).registryPath!] : [])]).open();
  }

  private openLocalNoteAction(path: string, kind: "add_inline_tag" | "repair_wikilink", inventory?: TaxonomyInventory): void {
    if (!this.safeApply?.localNote) return;
    const service = this.safeApply;
    const native = new ObsidianLocalNote(this.app, obsidianSafeApplyPort(this.app), () => ({
      profile: this.settings.tagTaxonomyProfile, registryPath: organizationPreferences(this.settings.organizationAudit).registryPath,
    }));
    new LocalNoteModal(this.app, path, kind, native, service, () => new OperationHistoryModal(this.app, service).open(), inventory).open();
  }

  getOrganizationRegistry(): OrganizationRegistry {
    return this.organizationRegistry ??= new OrganizationRegistry(this.app, {
      get: () => organizationPreferences(this.settings.organizationAudit),
      save: (next, expected, signal, expectedProfile) => this.saveSettings(undefined, undefined, undefined, undefined, undefined, undefined, { next, expected, signal, expectedProfile }),
    }, () => parseTaxonomyProfile(this.settings.tagTaxonomyProfile), () => this.notifyLanguageModelSettingsChanged());
  }

  getTaxonomyProfilePort(): TaxonomyProfilePort {
    return {
      get: () => this.getOrganizationRegistry().profile,
      subscribe: listener => {
        this.taxonomyProfileListeners.add(listener);
        return () => { this.taxonomyProfileListeners.delete(listener); };
      },
      save: async (next, expected, signal) => {
        try { await this.saveSettings(undefined, undefined, undefined, undefined, undefined, { next, expected, signal }); }
        catch (error) { throw error instanceof TaxonomyError ? error : new TaxonomyError("save"); }
      },
    };
  }

  private notifyLanguageModelSettingsChanged(): void {
    registryFor(this.app)?.modelChanged();
    for (const listener of [...this.languageModelListeners, ...this.taxonomyProfileListeners]) {
      try { listener(); } catch { /* Observers cannot fail settings persistence. */ }
    }
  }

  getSemanticSettingsPort(): SemanticSettingsPort {
    return {
      get: () => ({ ...this.settings.semantic }),
      update: async (next, expected) => {
        try { await this.saveSettings(undefined, next, expected); }
        catch { throw new Error("Could not save semantic settings."); }
        return { ...this.settings.semantic };
      },
    };
  }

  /** Command and Connect reuse the same cached application and guarded approval implementation. */
  openProposalReview(): void {
    const settings = this.settings.companion;
    if (!settings.enabled) { new Notice(tr("@connect.review-disabled")); return; }
    const signature = companionConfigurationSignature(settings);
    try {
      if (this.proposalApplication?.signature !== signature) this.proposalApplication = { signature,
        value: new ProposalApplication(new CompanionClient({ ...settings }), settings.vaultId, new ObsidianProposalVault(this.app)) };
      new ProposalReviewModal(this.app, this.proposalApplication.value).open();
    } catch { new Notice(tr("@connect.error.invalid")); }
  }

  getCompanionSettingsPort(): CompanionSettingsPort {
    return {
      get: () => ({ ...this.settings.companion }),
      update: async (next, expected) => {
        try { await this.saveSettings(undefined, undefined, undefined, undefined, { next, expected }); }
        catch { throw new Error("Could not save Companion settings."); }
        return { ...this.settings.companion };
      },
      subscribe: (listener) => {
        this.companionListeners.add(listener);
        return () => { this.companionListeners.delete(listener); };
      },
    };
  }

  notifyCompanionSettingsChanged(): void {
    const signature = companionConfigurationSignature(this.settings.companion);
    if (signature === this.companionConfiguration) return;
    this.companionConfiguration = signature;
    this.semanticController?.notifyCompanionSettingsChanged();
    for (const listener of this.companionListeners) {
      try { listener(); } catch { /* Observers cannot fail settings persistence. */ }
    }
  }

  async saveSettings(health?: HealthPreferences, semantic?: EmbeddingSettings, expectedSemantic?: EmbeddingSettings,
    languageModel?: { next: LanguageModelSettingsSnapshot; expected?: LanguageModelSettingsSnapshot },
    companion?: { next: CompanionSettingsUpdate; expected?: CompanionSettings },
    taxonomy?: { next: TagTaxonomyProfile; expected: TagTaxonomyProfile | null; signal: AbortSignal },
    organization?: { next: OrganizationPreferences; expected: OrganizationPreferences; signal: AbortSignal; expectedProfile?: string }) {
    const nextHealth = health ? { ...health } : undefined;
    const nextSemantic = semantic ? { ...semantic } : undefined;
    const expected = expectedSemantic ? { ...expectedSemantic } : undefined;
    const nextLanguageModel = languageModel ? languageModelSettingsSnapshot(languageModel.next) : undefined;
    const expectedLanguageModel = languageModel?.expected ? languageModelSettingsSnapshot(languageModel.expected) : undefined;
    const nextCompanion = companion ? { ...companion.next } : undefined;
    const expectedCompanion = companion?.expected ? { ...companion.expected } : undefined;
    const nextOrganization = organization ? organizationPreferences(organization.next) : undefined;
    const expectedOrganization = organization ? JSON.stringify(organization.expected) : undefined;
    const nextTaxonomy = taxonomy ? requireTaxonomyProfile(taxonomy.next) : undefined;
    const expectedTaxonomy = taxonomy ? JSON.stringify(taxonomy.expected) : undefined;
    const rollback = structuredClone(this.settings);
    this.notifyCompanionSettingsChanged();
    // Read ordinary settings inside the same queue, so neither transaction loses concurrent edits.
    const save = this.settingsSave.then(async () => {
      const taxonomyStamp = () => JSON.stringify(this.settings.tagTaxonomyProfile ?? null);
      const organizationStamp = () => JSON.stringify(organizationPreferences(this.settings.organizationAudit));
      if (organization?.signal.aborted) throw new OrganizationError("cancelled");
      if (organization && (organizationStamp() !== expectedOrganization || organization.expectedProfile !== undefined && taxonomyStamp() !== organization.expectedProfile)) throw new OrganizationError("conflict");
      if (taxonomy && (this.getOrganizationRegistry().invalidPreferences || this.getOrganizationRegistry().path)) throw new TaxonomyError("registry");
      if (taxonomy?.signal.aborted) throw new TaxonomyError("cancelled");
      if (taxonomy && expectedTaxonomy !== taxonomyStamp()) throw new TaxonomyError("conflict");
      const previousTaxonomy = taxonomyStamp();
      const matches = (previous: EmbeddingSettings): boolean => Object.entries(previous)
        .every(([key, value]) => this.settings.semantic[key as keyof EmbeddingSettings] === value);
      // An Advanced edit during the connection test must not be overwritten by its older candidate.
      if (expected && !matches(expected)) {
        throw new Error("Semantic settings changed during connection.");
      }
      if (expectedLanguageModel && !sameLanguageModelConnection(this.settings, expectedLanguageModel)) {
        throw new Error("Language model settings changed during connection.");
      }
      const matchesCompanion = (value: CompanionSettings): boolean => companionConfigurationSignature(value) === companionConfigurationSignature(this.settings.companion);
      if (expectedCompanion && !matchesCompanion(expectedCompanion)) throw new Error("Companion settings changed during connection.");
      const previousCompanion = nextCompanion ? { ...this.settings.companion } : undefined;
      // The Simple surface owns only these three fields; Advanced retains timeout and stable identity.
      const companionConnection = nextCompanion ? { ...this.settings.companion, enabled: nextCompanion.enabled,
        endpoint: nextCompanion.endpoint ?? this.settings.companion.endpoint,
        token: nextCompanion.token ?? this.settings.companion.token } : undefined;
      const previousSemantic = nextSemantic ? { ...this.settings.semantic } : undefined;
      const previousLanguageModel = nextLanguageModel ? languageModelSettingsSnapshot(this.settings) : undefined;
      // Simple setup owns only connection fields. Never roll back newer Advanced tuning.
      const connection = nextLanguageModel ? { provider: nextLanguageModel.provider, apiKey: nextLanguageModel.apiKey,
        model: nextLanguageModel.model, baseUrl: nextLanguageModel.baseUrl } : undefined;
      if (connection && connection.provider !== this.settings.provider) {
        const { provider, model, baseUrl, apiKey } = this.settings;
        const profiles = { ...this.settings.inactiveProviderProfiles, [provider]: { model, baseUrl, apiKey } };
        delete profiles[connection.provider];
        Object.assign(connection, { inactiveProviderProfiles: profiles });
      }
      const savedSettings = { ...this.settings, deepAudit: { ...this.settings.deepAudit }, ...(nextHealth ? { health: nextHealth } : {}),
        ...(nextSemantic ? { semantic: nextSemantic } : {}), ...(nextTaxonomy ? { tagTaxonomyProfile: nextTaxonomy } : {}), ...(nextOrganization ? { organizationAudit: nextOrganization } : {}),
        ...connection, companion: companionConnection ?? { ...this.settings.companion } };
      const savedDeep = deepKnowledgeSettingsSnapshot(savedSettings);
      await this.persistSettings(savedSettings, rollback);
      this.publishDeepKnowledgeSettings(savedDeep);
      if ((previousSemantic && !matches(previousSemantic)) ||
        (previousLanguageModel && !sameLanguageModelConnection(this.settings, previousLanguageModel)) ||
        (previousCompanion && !matchesCompanion(previousCompanion)) || (taxonomy && previousTaxonomy !== taxonomyStamp()) ||
        (organization && (organizationStamp() !== expectedOrganization || organization.expectedProfile !== undefined && taxonomyStamp() !== organization.expectedProfile))) {
        // Legacy controls mutate before saving. If they changed during I/O, restore their current
        // configuration on disk inside this queue and reject the obsolete setup without publishing it.
        const correctedDeep = deepKnowledgeSettingsSnapshot(this.settings);
        await this.persistSettings({ ...this.settings, semantic: { ...this.settings.semantic }, companion: { ...this.settings.companion } });
        this.publishDeepKnowledgeSettings(correctedDeep);
        if (organization) throw new OrganizationError("conflict");
        if (taxonomy) throw new TaxonomyError("conflict");
        throw new Error("Settings changed during persistence.");
      }
      if (nextHealth) this.settings.health = nextHealth;
      if (nextSemantic) {
        // Preserve the reference captured by existing Advanced Settings controls.
        Object.assign(this.settings.semantic, nextSemantic);
        this.semanticController.notifySettingsChanged({ reconcile: false });
      }
      if (connection) Object.assign(this.settings, connection);
      if (companionConnection) Object.assign(this.settings.companion, companionConnection);
      if (nextTaxonomy) this.settings.tagTaxonomyProfile = nextTaxonomy;
      if (nextOrganization) {this.settings.organizationAudit = nextOrganization;notifyInstructionScope(this.app.vault);}
      this.notifyCompanionSettingsChanged();
      this.notifyLanguageModelSettingsChanged();
      this.floating?.refresh();
    });
    this.settingsSave = save.catch(() => undefined);
    return save;
  }

  /** Roll back failed legacy pre-mutations before the next queued save can persist them. */
  private async persistSettings(candidate: AIHubSettings, rollback?: AIHubSettings): Promise<void> {
    const attempted = structuredClone(candidate);
    try {
      await this.saveData(attempted);
      this.committedSettings = attempted;
    } catch (error) {
      const committed = this.committedSettings;
      if (committed && rollback) {
        const semanticBefore = JSON.stringify(this.settings.semantic);
        const decisionsBefore = JSON.stringify(this.settings.decisions);
        const rerankBefore = JSON.stringify(this.settings.rerank);
        const deepBefore = JSON.stringify(deepKnowledgeSettingsSnapshot(this.settings));
        const languageBefore = this.settings.language;
        const restore = <T extends object>(live: T, failed: T, durable: T): void => {
          for (const key of Object.keys(failed) as (keyof T)[]) {
            // A newer Advanced edit owns its value. Keep nested control references intact.
            if (live[key] === failed[key]) live[key] = durable[key];
          }
        };
        restore(this.settings, rollback, committed);
        for (const key of ["semantic", "rerank", "decisions", "companion", "deepAudit", "health"] as const) {
          restore(this.settings[key], rollback[key], committed[key]);
        }
        if (semanticBefore !== JSON.stringify(this.settings.semantic)) this.semanticController?.notifySettingsChanged({ reconcile: false });
        if (decisionsBefore !== JSON.stringify(this.settings.decisions)) this.semanticController?.notifyDecisionsSettingsChanged();
        if (rerankBefore !== JSON.stringify(this.settings.rerank)) this.semanticController?.notifyRerankSettingsChanged();
        if (languageBefore !== this.settings.language) setLanguage(this.settings.language ?? "auto");
        // An already-open consent cannot survive an attempted provider change, even after rollback.
        if (deepBefore !== JSON.stringify(deepKnowledgeSettingsSnapshot(this.settings))) this.deepKnowledgeConfigurationRevision++;
        this.notifyLanguageModelSettingsChanged();
        this.notifyCompanionSettingsChanged();
      }
      throw error;
    }
  }

  async openAuditModeModal() {
    const err = validateSettings(this.settings);
    if (err) {
      new Notice(err);
      return;
    }
    new AuditModeModal(this.app, this).open();
  }

  async runDeepVaultAudit() {
    const err = validateSettings(this.settings);
    if (err) {
      new Notice(err);
      return;
    }

    const index = await this.getIndex();
    const files = index.getStaleFiles(collectDeepAuditFiles(this.app));

    // ✅ Собираем config из настроек пользователя + дефолты для незаданных полей
    const config: Partial<DeepAuditConfig> = {
      batchSize: this.settings.deepAudit.batchSize,
      maxConcurrent: this.settings.deepAudit.maxConcurrent,
      delayBetweenBatchesMs: this.settings.deepAudit.delayMs,
    };

    const engine = new DeepAuditEngine(this.app, this.settings, config, index);
    const confirmed = await this.confirmDeepAudit(files.length);
    if (!confirmed) return;
    const progressModal = new DeepAuditProgressModal(this.app);
    progressModal.attachEngine(engine);
    progressModal.open();

    try {
      const report = await engine.run();
      progressModal.finish();
      await this.saveDeepAuditReport(report);
      new Notice(
        tr("✅ Глубокий аудит завершён за {s}с", { s: Math.round(report.durationMs / 1000) }),
      );
    } catch (err) {
      progressModal.close();
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes(tr("Отменено"))) {
        new Notice(tr("⏹ Аудит отменён"));
      } else {
        new Notice(tr("❌ Ошибка аудита: {msg}", { msg }));
      }
    }
  }

  async runSingleAudit(index: NoteIndexManager, onlyStale: boolean) {
    const config = {
      delayMs: this.settings.deepAudit.delayMs,
      maxRetries: 2,
      maxFileChars: 15_000,
      onlyStale,
    };

    const engine = new SingleAuditEngine(
      this.app,
      this.settings,
      index,
      config,
    );
    const progressModal = new SingleAuditProgressModal(this.app);
    progressModal.attachEngine(engine);
    progressModal.open();

    try {
      const report: SingleAuditReport = await engine.run();
      progressModal.finish();

      const msg = [
        tr(tr("✅ Single аудит завершён!")),
        tr("Проанализировано: {n}", { n: report.processedFiles }),
        tr("Пропущено (кэш): {n}", { n: report.skippedFiles }),
        tr("Ошибок: {n}", { n: report.failedFiles }),
        tr("Время: {s}с", { s: Math.round(report.durationMs / 1000) }),
      ].join("\n");

      new Notice(msg, 8000);
    } catch (err) {
      progressModal.close();
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes(tr("Отменено")) || msg.includes("abort")) {
        new Notice(tr("⏹ Аудит остановлен"));
      } else {
        new Notice(tr("❌ Ошибка Single аудита: {msg}", { msg }));
      }
    }
  }

  private confirmDeepAudit(
    fileCount: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const modal = new Modal(this.app);
      modal.titleEl.setText(tr("🔬 Глубокий аудит хранилища"));
      const c = modal.contentEl;

      c.createEl("p", {
        text: tr("@audit.confirm"),
      });

      const stats = c.createDiv({ cls: "ai-hub-query-box" });
      const statsData: Array<{ icon: string; label: string; value: string }> = [
        { icon: "file-text", label: tr("Файлов"), value: String(fileCount) },
      ];
      statsData.forEach(({ icon, label, value }) => {
        const row = stats.createDiv({ cls: "ai-hub-cost-row" });
        const iconEl = row.createSpan({ cls: "ai-hub-cost-icon" });
        setIcon(iconEl, icon);
        row.createSpan({ text: `${label}: `, cls: "ai-hub-cost-label" });
        row.createSpan({ text: value, cls: "ai-hub-cost-val" });
      });
      stats.createDiv({
        text: tr("Стоимость зависит от вашего провайдера и тарифа"),
        cls: "ai-hub-cost-note",
      });

      c.createDiv({
        text: tr("@audit.outputs"),
        cls: "ai-hub-warning",
      });

      let done = false;
      const btns = c.createDiv({ cls: "modal-button-container" });
      new ButtonComponent(btns)
        .setButtonText(tr("Отмена"))
        .setIcon("x")
        .onClick(() => {
          done = true;
          resolve(false);
          modal.close();
        });
      new ButtonComponent(btns)
        .setButtonText(tr("Начать анализ"))
        .setIcon("play")
        .setCta()
        .onClick(() => {
          done = true;
          resolve(true);
          modal.close();
        });
      modal.onClose = () => {
        if (!done) resolve(false);
      };
      modal.open();
    });
  }

  private async saveDeepAuditReport(report: FinalAuditReport) {
    const dateStr = new Date()
      .toLocaleString(dateLocale())
      .replace(/[/:]/g, "-")
      .replace(",", "");
    const durationStr = `${Math.round(report.durationMs / 1000)}с`;

    const clustersMd = report.clusters
      .map((c) => {
        const files = c.filePaths
          .slice(0, 20)
          .map((p) => `  - ${noteToWikiLink(p)}`)
          .join("\n");
        const more =
          c.filePaths.length > 20
            ? "\n" + tr("  - _...и ещё {n} файлов_", { n: c.filePaths.length - 20 })
            : "";
        return tr("@deep_cluster", {
          name: c.name,
          desc: c.description,
          count: c.fileCount,
          moc: c.suggestedMOC,
          files,
          more,
        });
      })
      .join("\n\n---\n\n");

    const content = tr("@deep_report", {
      iso: new Date().toISOString(),
      duration: durationStr,
      processed: report.processedFiles,
      failed: report.failedFiles,
      total: report.totalFiles,
      nclusters: report.clusters.length,
      clustersMd,
      insights: report.globalInsights,
      actionPlan: report.actionPlan,
    });

    const path = normalizePath(`Deep-Audit-${dateStr}.md`);
    const file = await this.app.vault.create(path, content);

    // Создаём расширенный Canvas
    await this.createDeepAuditCanvas(dateStr, report);

    await this.app.workspace.getLeaf().openFile(file);
  }

  private async createDeepAuditCanvas(
    dateStr: string,
    report: FinalAuditReport,
  ) {
    const canvasPath = normalizePath(`Deep-Audit-Map-${dateStr}.canvas`);

    const nodes: Record<string, unknown>[] = [
      {
        id: "center",
        type: "text",
        text: tr("@deep_canvas_center", {
          date: new Date().toLocaleDateString(dateLocale()),
          n: report.processedFiles,
          c: report.clusters.length,
        }),
        x: 0,
        y: 0,
        width: 400,
        height: 250,
        color: "4",
      },
    ];

    const edges: Record<string, unknown>[] = [];
    const radius = 700;
    const angleStep = (2 * Math.PI) / Math.max(1, report.clusters.length);

    report.clusters.forEach((cluster, i) => {
      const angle = i * angleStep;
      const x = Math.round(Math.cos(angle) * radius) - 175;
      const y = Math.round(Math.sin(angle) * radius) - 125;

      const nodeId = `cluster-${i}`;
      const fileList = cluster.filePaths
        .slice(0, 10)
        .map((p) => `- ${noteToWikiLink(p)}`)
        .join("\n");

      nodes.push({
        id: nodeId,
        type: "text",
        text: `## ${cluster.name}\n*${cluster.description}*\n\n**MOC:** \`${cluster.suggestedMOC}\`\n\n${fileList}${cluster.filePaths.length > 10 ? `\n_...+${cluster.filePaths.length - 10}_` : ""}`,
        x,
        y,
        width: 350,
        height: 300,
        color: String((i % 6) + 1),
      });

      edges.push({
        id: `edge-${i}`,
        fromNode: "center",
        toNode: nodeId,
      });
    });

    await this.app.vault.create(
      canvasPath,
      JSON.stringify({ nodes, edges }, null, 2),
    );
  }
  // === Основной стриминг ===
  async runAIStream(editor: Editor, mode: Mode) {
    const err = validateSettings(this.settings);
    if (err) {
      new Notice(err);
      return;
    }

    const source = this.app.workspace.activeEditor?.file;
    if (!source) return;
    if (instructionPath(this.app.vault,source.path)) return;
    const ticket=registryFor(this.app)?.ticket(mode==="selection" && editor.getSelection()?.trim() ? "editor-selection" : mode==="vault" ? "editor-vault" : "editor-write");
    const current = () => ticket?.current()!==false && !instructionPath(this.app.vault,source.path) && this.isStreamTarget(editor, source);
    const original=editor.getValue(), selection=editor.getSelection();
    if (protectedMarkdownContent(original)) return;
    const sourceCurrent=()=>current() && editor.getValue()===original && (mode!=="selection" || editor.getSelection()===selection);
    if (!current()) return;
    const selPreview =
      mode === "selection" ? editor.getSelection()?.slice(0, 200) : undefined;
    const prompt = await promptUser(
      this.app,
      mode === "vault" ? tr("Запрос для поиска:") : tr("Что добавить/изменить?"),
      {
        mode,
        selectionPreview: selPreview,
        modelName: this.settings.model,
        lastPrompt: this.lastPrompt || undefined,
      },
    );
    if (!prompt || !sourceCurrent()) return;
    this.lastPrompt = prompt;

    const target = await this.awaitInsertionMenu(editor, mode);
    if (!target || !sourceCurrent()) return;

    const loadingNotice = notify("loading", tr("AI думает и пишет..."));

    try {
      const { system, user } = this.buildPrompts(editor, mode, prompt, await ticket?.resolve());
      if (!sourceCurrent()) return;

      if (target === "clipboard") {
        const fullRes = await callOpenRouter(this.settings, system, user);
        if (!sourceCurrent()) return;
        await navigator.clipboard.writeText(fullRes);
        loadingNotice.hide();
        notify("success", tr("Скопировано в буфер"));
        return;
      }

      if (target === "new") {
        await this.streamToNewNote(system, user, prompt, sourceCurrent, ticket);
        loadingNotice.hide();
        notify("success", tr("Новая заметка создана"));
        return;
      }

      await this.prepareInsertionPoint(editor, target);
      await this.streamIntoEditor(editor, target, system, user, source, ticket);

      loadingNotice.hide();
      notify("success", tr("Готово"));
    } catch (err) {
      loadingNotice.hide();
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(err instanceof Error && err.name === "AbortError" ? tr("Генерация отменена.") : `❌ Ошибка генерации: ${msg}`);
    }
  }

  private buildPrompts(
    editor: Editor,
    mode: Mode,
    prompt: string, instruction?: string,
  ): { system: string; user: string } {
    const sel = editor.getSelection();
    if (mode === "selection" && sel?.trim()) return editRoles("editor-selection",sel,prompt,instruction);
    let material = editor.getValue();
    if (material.length > STREAM_CONTEXT_MAX_CHARS) material = material.slice(0,STREAM_CONTEXT_MAX_CHARS)+"\n... [контекст обрезан]";
    return editRoles(mode === "vault" ? "editor-vault" : "editor-write",material,prompt,instruction);
  }

  private async streamToNewNote(system: string, user: string, prompt: string, sourceCurrent: () => boolean, ticket?: PromptTicket) {
    const folder = this.settings.newNoteFolder?.trim() ?? "";
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
    const timeStr = now.toTimeString().slice(0, 5).replace(":", "");
    const topicStr =
      prompt
        .slice(0, 30)
        .replace(/[^a-zA-Z0-9а-яА-ЯёЁ\s]/g, "")
        .trim()
        .replace(/\s+/g, "-") || "response";

    const filename =
      sanitizeFileName(
        (this.settings.filenameTemplate || "AI-{{date}}-{{topic}}")
          .replace("{{date}}", dateStr)
          .replace("{{time}}", timeStr)
          .replace("{{topic}}", topicStr),
      ) || "response";

    const path = normalizePath(
      folder ? `${folder}/${filename}.md` : `${filename}.md`,
    );

    if (folder && !this.app.vault.getAbstractFileByPath(folder)) {
      await this.app.vault.createFolder(folder).catch(() => {
        /* уже существует */
      });
    }

    if (!sourceCurrent()) throw new DOMException(tr("Генерация отменена."), "AbortError");
    const newFile = await this.app.vault.create(path, "");
    if (!sourceCurrent()) throw new DOMException(tr("Генерация отменена."), "AbortError");
    await this.app.workspace.getLeaf().openFile(newFile);

    const destination = this.app.workspace.activeEditor;
    if (destination?.file !== newFile || !destination.editor)
      throw new DOMException(tr("Генерация отменена."), "AbortError");
    await this.streamIntoEditor(destination.editor, "new", system, user, newFile, ticket);
  }

  private isStreamTarget(editor: Editor, file: TFile): boolean {
    const active = this.app.workspace.activeEditor;
    return active?.editor === editor && active.file === file && this.app.vault.getFileByPath(file.path) === file;
  }

  private async streamIntoEditor(
    editor: Editor,
    target: InsertionType,
    system: string,
    user: string,
    file: TFile, ticket?: PromptTicket,
  ) {
    const workspace = this.app.workspace;
    const controller = new AbortController();
    const lifetime = this.addChild(new Component());
    const checkSource = () => {
      if (ticket?.current()===false || !this.isStreamTarget(editor, file)) controller.abort();
    };
    const requireCurrent = () => {
      checkSource();
      if (controller.signal.aborted) throw new DOMException(tr("Генерация отменена."), "AbortError");
    };
    lifetime.register(() => controller.abort());
    try {
      lifetime.registerEvent(workspace.on("file-open", opened => {
        if (opened !== file) controller.abort();
        else checkSource();
      }));
      lifetime.registerEvent(workspace.on("active-leaf-change", checkSource));
      lifetime.registerEvent(workspace.on("layout-change", checkSource));
      requireCurrent();
      let { line, ch } = target === "new" ? { line: 0, ch: 0 } : editor.getCursor("to");
      await streamOpenRouter(this.settings, system, user, chunk => {
        // Obsidian can reuse the same editor when a different note opens in its leaf.
        requireCurrent();
        editor.replaceRange(chunk, { line, ch });
        const newlines = chunk.split("\n");
        if (newlines.length > 1) {
          line += newlines.length - 1;
          ch = newlines[newlines.length - 1].length;
        } else {
          ch += chunk.length;
        }
        if (target !== "replace" && target !== "new") editor.setCursor({ line, ch });
      }, { maxTokens: MAX_TOKENS_STREAM, signal: controller.signal });
      requireCurrent();
    } finally {
      this.removeChild(lifetime);
    }
  }

  async awaitInsertionMenu(
    _editor: Editor,
    mode: Mode,
  ): Promise<InsertionType | null> {
    const opts =
      mode === "selection" ? SELECTION_INSERTION_OPTIONS : INSERTION_OPTIONS;
    const def: InsertionType = opts.includes(this.settings.defaultInsertion)
      ? this.settings.defaultInsertion
      : opts[0];

    return new Promise((resolve) => {
      const menu = new Menu();
      let resolved = false;

      opts.forEach((opt) => {
        menu.addItem((item) => {
          item
            .setTitle(tr(INSERTION_LABELS[opt]))
            .setIcon(opt === def ? "check" : INSERTION_ICONS[opt])
            .onClick(() => {
              resolved = true;
              resolve(opt);
            });
        });
      });

      menu.onHide(() => {
        if (!resolved) resolve(null);
      });

      const rect = activeDocument.body.getBoundingClientRect();
      menu.showAtPosition({ x: rect.width / 2, y: rect.height / 3 });
    });
  }

  async prepareInsertionPoint(editor: Editor, target: InsertionType) {
    switch (target) {
      case "end": {
        const lastLine = editor.lastLine();
        const lastCh = editor.getLine(lastLine).length;
        editor.replaceRange("\n\n", { line: lastLine, ch: lastCh });
        editor.setCursor({ line: lastLine + 2, ch: 0 });
        break;
      }
      case "beginning":
        editor.setCursor({ line: 0, ch: 0 });
        editor.replaceRange("\n\n", { line: 0, ch: 0 });
        editor.setCursor({ line: 0, ch: 0 });
        break;
      case "replace":
        break;
      case "after":
        editor.setCursor(editor.getCursor("to"));
        editor.replaceSelection("\n\n");
        break;
      case "cursor":
        editor.replaceSelection("");
        break;
    }
  }

  // === Dataview ===
  async generateDataview(editor: Editor) {
    if(instructionPath(this.app.vault,this.app.workspace.activeEditor?.file?.path??""))return;
    const err = validateSettings(this.settings);
    if (err) {
      new Notice(err);
      return;
    }

    const ticket=registryFor(this.app)?.ticket("dataview");
    const p = await promptUser(this.app, tr("Что показать?"));
    if (!p) return;

    const notice = notify("loading", tr("Генерирую Dataview..."));
    try {
      const roles=editRoles("dataview","",p,await ticket?.resolve()); ticket?.assert();
      const r = await callOpenRouter(
        this.settings, roles.system, roles.user,
        { maxTokens: MAX_TOKENS_DATAVIEW },
      );
      ticket?.assert();
      const cleaned = r
        .replace(/```[a-zA-Z]*\n?/g, "")
        .replace(/```/g, "")
        .trim()
        .replace(/^dataview\s*/i, "");

      if (!/^(TABLE|LIST|TASK|CALENDAR|FROM)/i.test(cleaned)) {
        throw new Error(tr("Некорректный ответ AI"));
      }
      editor.replaceSelection(`\n\`\`\`dataview\n${cleaned}\n\`\`\`\n`);
      notice.hide();
      notify("success", tr("Dataview создан"));
    } catch (err) {
      notice.hide();
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(`❌ Ошибка генерации: ${msg}`);
    }
  }

  // === Контекстное меню ===
  addContextMenuItems(menu: Menu, editor: Editor, sourceFile?: TFile | null) {
    const sel = editor.getSelection() || "";
    const file = sourceFile ?? this.app.workspace.activeEditor?.file;

    menu.addSeparator();
    menu.addItem((sub) =>
      sub
        .setSection("ai-hub")
        .setTitle(tr("Улучшить стиль"))
        .setIcon("sparkles")
        .onClick(() => this.quickAction(editor, sel, tr("Улучши стиль"), "quick-style", file)),
    );
    menu.addItem((sub) =>
      sub
        .setSection("ai-hub")
        .setTitle(tr("Сократить"))
        .setIcon("minimize-2")
        .onClick(() => this.quickAction(editor, sel, tr("Сократи"), "quick-shorten", file)),
    );
    menu.addItem((sub) =>
      sub
        .setSection("ai-hub")
        .setTitle(tr("Перефразировать"))
        .setIcon("refresh-cw")
        .onClick(() => this.quickAction(editor, sel, tr("Перефразируй"), "quick-rephrase", file)),
    );
    menu.addItem((sub) =>
      sub
        .setSection("ai-hub")
        .setTitle(tr("Создать Dataview"))
        .setIcon("table")
        .onClick(() => this.generateDataview(editor)),
    );
    menu.addItem((sub) =>
      sub
        .setSection("ai-hub")
        .setTitle(tr("Флешкарты"))
        .setIcon("layers")
        .onClick(() => {
          const file = this.app.workspace.getActiveFile();
          if (file) void this.generateFlashcardsForNote(file);
        }),
    );
    menu.addItem((sub) =>
      sub
        .setSection("ai-hub")
        .setTitle(tr("Разбить заметку на атомарные"))
        .setIcon("git-fork")
        .onClick(() => {
          if (sourceFile) void this.atomizeNote(sourceFile);
        }),
    );
  }

  async quickAction(editor: Editor, sel: string, action: string, id: Workflow="quick-style", file = this.app.workspace.activeEditor?.file) {
    if (!file || !this.isStreamTarget(editor, file) || instructionPath(this.app.vault,file.path)) return;
    const original = editor.getValue();
    if (protectedMarkdownContent(original)) return;
    const current = () => this.isStreamTarget(editor, file) && !instructionPath(this.app.vault,file.path) && editor.getValue() === original && editor.getSelection() === sel;
    if (!sel.trim()) {
      new Notice(tr("Сначала выделите текст"));
      return;
    }
    const notice = new Notice(tr("🤖 Думаю..."), 0);
    try {
      const ticket=registryFor(this.app)?.ticket(id);
      const roles=editRoles(id,sel,action,await ticket?.resolve());ticket?.assert();
      if (!current()) return;
      const r = await callOpenRouter(
        this.settings, roles.system, roles.user,
        { maxTokens: MAX_TOKENS_BATCH },
      );
      const cleaned = r
        .replace(/```[a-zA-Z]*\n?/g, "")
        .replace(/```/g, "")
        .trim();
      ticket?.assert();
      if (!current()) return;
      editor.replaceSelection(cleaned);
      new Notice(tr("✅ Готово"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(`❌ Ошибка: ${msg}`);
    } finally {
      notice.hide();
    }
  }

  // === Аудит хранилища ===
  async runVaultAudit() {
    const progressModal = new ProgressModal(this.app, tr("Анализ хранилища"));
    progressModal.open();

    const ticket=registryFor(this.app)?.ticket("audit");
    const allFiles = this.app.vault.getMarkdownFiles().filter((file) => {
      if(instructionPath(this.app.vault,file.path))return false;
      const path = file.path.toLowerCase();
      const cfg = this.app.vault.configDir.toLowerCase() + "/";
      return (
        !path.startsWith(cfg) &&
        !path.startsWith("templates/") &&
        !file.basename.startsWith(".")
      );
    });

    const stats: VaultAuditStats = {
      total: 0,
      withTags: 0,
      orphaned: 0,
      folderDistribution: {},
      tagUsage: {},
    };

    const resolvedLinks = this.app.metadataCache.resolvedLinks;
    let snapshot = "NAME | PATH | TAGS | LINKS\n";
    const admitted: Array<{ file: TFile; path: string; mtime: number; size: number }> = [];

    for (let i = 0; i < allFiles.length; i++) {
      const file = allFiles[i];
      progressModal.update(i, allFiles.length);

      // Only metadata is sent. The saved source determines whether that metadata may leave the vault.
      const verified = await readSavedNote(this.app, file.path);
      if (verified.state !== "ready" || verified.file !== file) continue;
      admitted.push({ file, path: file.path, mtime: verified.modified, size: verified.bytes });
      stats.total++;
      const cache = this.app.metadataCache.getFileCache(file);
      const tags = this.extractAllTags(cache);
      const linksCount = cache?.links?.length ?? 0;
      const backlinksCount = this.countBacklinks(file, resolvedLinks);
      const totalConnections = linksCount + backlinksCount;

      if (tags.length > 0) stats.withTags++;
      if (totalConnections === 0) stats.orphaned++;

      const folder = file.parent?.path || "root";
      stats.folderDistribution[folder] =
        (stats.folderDistribution[folder] || 0) + 1;
      tags.forEach((t) => (stats.tagUsage[t] = (stats.tagUsage[t] || 0) + 1));

      snapshot += `${file.basename} | ${file.path} | ${tags.join(", ")} | ${totalConnections}\n`;

      if (i % 40 === 0) await new Promise((r) => window.setTimeout(r, 1));
    }

    progressModal.close();
    if (!stats.total) { new Notice(tr("@knowledge.empty")); return; }

    if (snapshot.length > VAULT_SNAPSHOT_MAX_CHARS) {
      new Notice(tr("Хранилище большое — данные для API обрезаны."));
      snapshot =
        snapshot.slice(0, VAULT_SNAPSHOT_MAX_CHARS) + "\n... [обрезано]";
    }

    const topFolders = Object.entries(stats.folderDistribution)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    const topTags = Object.entries(stats.tagUsage)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);

    const auditPrompt = stageMessages.audit(stats.total, stats.withTags, stats.orphaned, snapshot);
    const current = () => admitted.every(({ file, path, mtime, size }) => file.path === path &&
      this.app.vault.getFileByPath(path) === file && file.stat.mtime === mtime && file.stat.size === size && !instructionPath(this.app.vault, path));
    await this.generateFinalReport(auditPrompt, stats, topFolders, topTags, current, ticket);
  }

  private async generateFinalReport(
    prompt: string,
    stats: VaultAuditStats,
    folders: Array<[string, number]>,
    tags: Array<[string, number]>,
    current: () => boolean,
    ticket?: PromptTicket,
  ) {
    const notice = new Notice(tr("ИИ формирует дашборд..."), 0);
    try {
      const system = systemWith("audit", tr("Ты эксперт по визуализации знаний в Obsidian."), await ticket?.resolve());
      ticket?.assert();
      if (!current()) throw new Error(tr("@floating.error.source"));
      const aiAdvice = await callOpenRouter(
        { ...this.settings, temperature: 0.3 },
        system,
        prompt,
        { maxTokens: MAX_TOKENS_AUDIT },
      );

      ticket?.assert();
      const dateStr = new Date().toLocaleString(dateLocale()).replace(/[/:]/g, "-");
      const connectivity =
        stats.total > 0
          ? Math.round(((stats.total - stats.orphaned) / stats.total) * 100)
          : 0;

      const statusStr =
        stats.orphaned > stats.total * 0.3
          ? tr(tr("⚠️ Требуется структуризация"))
          : tr(tr("✅ В порядке"));
      const report = tr("@dash_report", {
        iso: new Date().toISOString(),
        total: stats.total,
        conn: connectivity,
        status: statusStr,
        advice: aiAdvice,
        folders: folders
          .map((f) => tr("@folder_line", { name: f[0], n: f[1] }))
          .join("\n"),
        tags: tags.map((x) => `#${x[0].replace("#", "")}`).join(" "),
        orphans: stats.orphaned,
      });

      const reportFile = await this.app.vault.create(
        normalizePath(`Audit-Dashboard-${dateStr}.md`),
        report,
      );
      await this.createAuditCanvas(dateStr, stats, aiAdvice, folders);
      await this.app.workspace.getLeaf().openFile(reportFile);

      notice.hide();
      new Notice(tr("✅ Дашборд и Canvas созданы"));
    } catch (err) {
      notice.hide();
      const msg = err instanceof Error ? err.message : String(err);
      new Notice(tr("❌ Ошибка создания дашборда: {msg}", { msg }));
    }
  }

  private async createAuditCanvas(
    dateStr: string,
    stats: VaultAuditStats,
    aiAdvice: string,
    folders: Array<[string, number]>,
  ) {
    const canvasPath = normalizePath(`Audit-Map-${dateStr}.canvas`);
    const canvasData = {
      nodes: [
        {
          id: "center",
          type: "text",
          text: `# 📊 Veynrel vault audit\n${new Date().toLocaleDateString()}`,
          x: 0,
          y: 0,
          width: 400,
          height: 200,
          color: "1",
        },
        {
          id: "stats",
          type: "text",
          text: tr("@canvas_stats", { total: stats.total, orphans: stats.orphaned }),
          x: -450,
          y: -100,
          width: 300,
          height: 200,
        },
        {
          id: "advice",
          type: "text",
          text: tr("@canvas_advice", { advice: aiAdvice.slice(0, 1000) + (aiAdvice.length > 1000 ? "..." : "") }),
          x: 0,
          y: 250,
          width: 850,
          height: 400,
        },
        {
          id: "folders",
          type: "text",
          text: tr("@canvas_folders", { folders: folders.map((f) => `- ${f[0]}`).join("\n") }),
          x: 450,
          y: -100,
          width: 300,
          height: 200,
        },
      ],
      edges: [
        {
          id: "e1",
          fromNode: "center",
          fromSide: "left",
          toNode: "stats",
          toSide: "right",
        },
        {
          id: "e2",
          fromNode: "center",
          fromSide: "right",
          toNode: "folders",
          toSide: "left",
        },
        {
          id: "e3",
          fromNode: "center",
          fromSide: "bottom",
          toNode: "advice",
          toSide: "top",
        },
      ],
    };

    await this.app.vault.create(
      canvasPath,
      JSON.stringify(canvasData, null, 2),
    );
  }

  private extractAllTags(cache: CachedMetadata | null): string[] {
    const tags: string[] = cache?.tags?.map((t) => t.tag) ?? [];
    const fm = cache?.frontmatter;
    const fmTags: unknown = fm?.tags ?? fm?.tag;
    if (fmTags) {
      const extra: unknown[] = Array.isArray(fmTags)
        ? fmTags
        : typeof fmTags === "string" || typeof fmTags === "number"
          ? String(fmTags).split(/[,\s]+/)
          : [];
      extra.forEach((raw) => {
        if (typeof raw !== "string" && typeof raw !== "number") return;
        const t = String(raw).trim();
        if (t) tags.push(t.startsWith("#") ? t : `#${t}`);
      });
    }
    return [...new Set(tags)];
  }

  private countBacklinks(
    file: TFile,
    resolvedLinks: Record<string, Record<string, number>>,
  ): number {
    let count = 0;
    for (const sourcePath in resolvedLinks) {
      if (resolvedLinks[sourcePath][file.path]) count++;
    }
    return count;
  }

  // === Батч-обработка ===
  /** Programmatic entry for an already confirmed legacy Batch invocation. */
  async runBatchProcessing(files: TFile[], query: string, append = false, ticket=registryFor(this.app)?.ticket(append ? "recall" : "batch-custom")) {
    try {
      const plan=await this.batch.prepare(files,query,(ticket?.id ?? (append ? "recall":"batch-custom")) as Operation,false,ticket);
      await this.batch.run(plan,plan.choices.map(c=>({index:c.index,action:"new"})));
    } catch (error) {
      // Existing callers detach silently when their own R08 ticket is withdrawn.
      if(ticket?.current()!==false)throw error;
    }
  }

  // === Флешкарты (общая логика для батча и одной заметки) ===
  /**
   * Генерирует карточки по содержимому заметки и собирает новый контент:
   * исходный текст + секция "## Flashcards" с тегом #flashcards в конце.
   */
  async buildFlashcardsContent(
    content: string,
    prompt: string,
    settings: AIHubSettings = this.settings,
    options: RecallGenerationOptions = DEFAULT_GENERATION_OPTIONS,
  ): Promise<{ newContent: string; cardCount: number }> {
    const { newContent, cardCount, drafts } = await generateRecall(content, prompt, options, (system, source) =>
      callOpenRouter(settings, system, source, { requireFinishReason: true }));
    return { newContent, cardCount, ...(drafts[0]?.evidence ? { drafts } : {}) };
  }

  async generateFlashcardsForNote(file: TFile) {
    const notice = notify("loading", tr("Генерирую флешкарты..."));
    try {
      const result = await this.recallAuthoring?.generateForNote(file);
      if (!result) return;
      if (result.status === "success") notify("success", tr("✅ Создано флешкарт: {n}", { n: result.cardCount }));
      else new Notice(tr(`@recall.authoring.${result.status === "partial" && result.needsRecovery ? "recall-blocked" : result.reason}`));
    } catch { new Notice(tr("@recall.authoring.generation-failed")); }
    finally { notice.hide(); }
  }

  // === MOC из кластеров аудита ===
  generateMOCsFromClusters(): Promise<void> {
    if (this.mocTask) return this.mocTask;
    const task = this.confirmMocs().finally(() => { this.mocTask = undefined; });
    this.mocTask = task;
    return task;
  }

  private async confirmMocs(): Promise<void> {
    const ticket=registryFor(this.app)?.ticket("moc");
    const epoch = this.mocEpoch;
    try {
      const index = await this.getIndex();
      const prepared = await prepareMocs(this.app, index.getClusters(), this.settings);
      if (epoch !== this.mocEpoch) return;
      const choice = await new Promise<"confirm" | "audit" | "cancel">(resolve => {
        this.mocModal = new MocPreparationModal(this.app, prepared, resolve);
        this.mocModal.open();
      });
      this.mocModal = undefined;
      if (epoch !== this.mocEpoch || choice === "cancel") return;
      if (choice === "audit") { await this.openAuditModeModal(); return; }
      const current = await prepareMocs(this.app, index.getClusters(), this.settings);
      if (epoch !== this.mocEpoch) return;
      if (current.error || current.signature !== prepared.signature) {
        new Notice(tr("@processing.stale")); return;
      }
      await this.executePreparedMocs(prepared, epoch, ticket);
    } catch {
      if (epoch === this.mocEpoch) new Notice(tr("@processing.failed"));
    }
  }

  private async executePreparedMocs(prepared: MocPreparation, epoch: number, ticket?: PromptTicket): Promise<void> {
    const { clusters, folder, model } = prepared;
    const instruction=await ticket?.resolve();ticket?.assert();
    const vault = this.app.vault;
    const sourcesCurrent = (index: number) => prepared.sources[index].every(({path, file, mtime, size}) =>
      file && file.path === path && vault.getFileByPath(path) === file &&
      file.stat?.mtime === mtime && file.stat?.size === size && !instructionPath(vault, path));
    if (epoch !== this.mocEpoch || instructionPath(vault, folder) ||
      (vault.getAbstractFileByPath(folder) ?? null) !== prepared.root || !clusters.every((_, index) => sourcesCurrent(index))) {
      new Notice(tr("@processing.stale")); return;
    }
    const targetFolder = prepared.root ?? await vault.createFolder(folder);

    const notice = notify("loading", tr("Генерирую MOC..."));
    let cancelled = false;
    notice.containerEl.addEventListener("click", () => {
      cancelled = true;
    });

    let created = 0;
    const errors: string[] = [];
    for (let ci = 0; ci < clusters.length; ci++) {
      if (cancelled || epoch !== this.mocEpoch) break;
      const cluster = clusters[ci];
      const name = (cluster.name ?? "").trim();
      const paths = cluster.filePaths ?? [];
      notice.setMessage(
        tr("Генерирую MOC {a}/{b}... (клик — отмена)", {
          a: ci + 1,
          b: clusters.length,
        }),
      );
      // Ошибка одного кластера не обрывает остальные
      try {
        if (!sourcesCurrent(ci)) throw Error(tr("@processing.source-stale"));
        let desc = (cluster.description ?? "").trim();
        if (!desc) {
          ticket?.assert();
          // Описания из reduce нет — один запрос к LLM на кластер
          desc = (
            await callOpenRouter(
              model,
              systemWith("moc",tr("@moc_desc_sys"),instruction),
              stageMessages.moc(name,paths),
              { maxTokens: 200 },
            )
          ).trim();
          await new Promise((r) => window.setTimeout(r, BATCH_DELAY_MS));
        }

        const links = paths.map((p) => `- ${noteToWikiLink(p)}`).join("\n");

        const { path, existing, before } = prepared.targets[ci];
        const content = tr("@moc_note", {
          iso: new Date().toISOString(),
          title: name || "MOC",
          desc,
          n: paths.length,
          links,
        });

        const sealed = await sealMoc(path, content);
        if (cancelled || epoch !== this.mocEpoch) break;
        ticket?.assert();
        if (!sourcesCurrent(ci)) throw Error(tr("@processing.source-stale"));
        if (!canWriteMoc(this.app, targetFolder, path, existing)) throw Error(tr("@processing.destination-blocked"));
        if (existing) {
          await this.app.vault.process(existing, current => {
            if (current !== before || cancelled || epoch !== this.mocEpoch || !sourcesCurrent(ci) || !canWriteMoc(this.app, targetFolder, path, existing)) {
              throw Error(tr("@processing.destination-blocked"));
            }
            return sealed;
          });
        } else {
          await this.app.vault.create(path, sealed);
        }
        created++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${name || "?"}: ${msg}`);
      }
    }

    notice.hide();
    if (errors.length) {
      notify(
        "warning",
        tr("✅ Готово! Успешно: {ok}, ошибок: {err}", {
          ok: created,
          err: errors.length,
        }),
      );
      console.warn("[Veynrel] MOC errors:", errors);
    } else {
      notify("success", tr("✅ Создано MOC: {n}", { n: created }));
    }
  }

  // === Атомизация заметки (Zettelkasten) ===
  atomizeNote(file: TFile): Promise<void> {
    const existing = this.atomizationTasks.get(file);
    if (existing) return existing;
    const pending = this.createAtomicNotes(file).finally(() => this.atomizationTasks.delete(file));
    this.atomizationTasks.set(file, pending);
    return pending;
  }

  private createAtomicNotes(file: TFile): Promise<void> {
    return new Promise(resolve => {
      const modal = new GenerativeAtomizationModal(this.app, file, () => this.settings, () => {
        this.atomizationModals.delete(modal); resolve();
      });
      this.atomizationModals.add(modal); modal.open();
    });
  }

}

// === ПРОГРЕСС-МОДАЛКИ ===
class ProgressModal extends Modal {
  private bar: HTMLProgressElement;
  private text: HTMLElement;
  private spinner: HTMLElement;

  constructor(app: App, title: string) {
    super(app);
    this.titleEl.setText(title);
  }

  onOpen() {
    const root = this.contentEl.createDiv({ cls: "ai-hub-progress-root" });

    const statusRow = root.createDiv({ cls: "ai-hub-status-row" });
    this.spinner = statusRow.createSpan({ cls: "ai-hub-spinner" });
    this.text = statusRow.createDiv({
      cls: "ai-hub-progress-text",
      text: tr("Сбор данных..."),
    });
    this.text.addClass("ai-hub-status-text");

    this.bar = root.createEl("progress", { cls: "ai-hub-progress-bar" });
    this.bar.setAttribute("aria-label", tr("Прогресс операции"));
    this.bar.max = 100;
    this.bar.value = 0;
  }

  update(current: number, total: number) {
    if (total <= 0) return;
    const percent = Math.round((current / total) * 100);
    this.bar.value = percent;
    this.bar.setAttribute("aria-valuenow", String(percent));
    this.text.setText(tr("Обработано: {cur} / {total} — {pct}%", { cur: current, total, pct: percent }));
    if (percent >= 100) this.spinner.addClass("ai-hub-hidden");
  }
}

// === УВЕДОМЛЕНИЯ ===
/**
 * Типизированные уведомления с цветовой полосой слева.
 * type: 'success' | 'error' | 'warning' | 'info' | 'loading'
 * loading — timeout=0 (не исчезает), скрывай вручную через notice.hide()
 */
function notify(
  type: "success" | "error" | "warning" | "info" | "loading",
  message: string,
  durationMs?: number,
): Notice {
  const defaultDur: Record<string, number> = {
    success: 3500,
    error: 7000,
    warning: 5000,
    info: 3000,
    loading: 0,
  };
  const n = new Notice(message, durationMs ?? defaultDur[type]);
  n.containerEl.addClass("ai-hub-notice", `ai-hub-notice-${type}`);
  return n;
}

// === БЫСТРЫЙ ВВОД ===
function promptUser(
  app: App,
  placeholder: string,
  opts?: {
    mode?: Mode;
    selectionPreview?: string;
    modelName?: string;
    lastPrompt?: string;
  },
): Promise<string | null> {
  return new Promise((resolve) => {
    new SimplePromptModal(app, placeholder, resolve, opts).open();
  });
}

class SimplePromptModal extends Modal {
  private resolve: (result: string | null) => void;
  private placeholder: string;
  private resolved = false;
  private readonly maxLength = 2000;
  private opts: {
    mode?: Mode;
    selectionPreview?: string;
    modelName?: string;
    lastPrompt?: string;
  };

  constructor(
    app: App,
    placeholder: string,
    resolve: (result: string | null) => void,
    opts?: {
      mode?: Mode;
      selectionPreview?: string;
      modelName?: string;
      lastPrompt?: string;
    },
  ) {
    super(app);
    this.placeholder = placeholder;
    this.resolve = resolve;
    this.opts = opts ?? {};
    this.modalEl.addClass("ai-hub-prompt-modal");
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();

    // ── Шапка: иконка + заголовок + бейдж модели ──────────────────
    const header = contentEl.createDiv({ cls: "ai-hub-prompt-header" });

    const titleDiv = header.createDiv({ cls: "ai-hub-prompt-title" });
    const iconSpan = titleDiv.createSpan({ cls: "ai-hub-accent-icon" });
    let titleText = tr("AI Запрос");
    let iconName = "sparkles";
    if (this.opts.mode === "selection") {
      titleText = tr("Обработать выделение");
      iconName = "text-cursor";
    } else if (this.opts.mode === "vault") {
      titleText = tr("Запрос по хранилищу");
      iconName = "database";
    }
    setIcon(iconSpan, iconName);
    titleDiv.createSpan({ text: titleText });

    if (this.opts.modelName) {
      const shortName =
        this.opts.modelName.split("/").pop() ?? this.opts.modelName;
      const badge = header.createSpan({ cls: "ai-hub-model-badge" });
      badge.setText(shortName);
      badge.setAttribute("title", this.opts.modelName);
    }

    // ── Сниппет выделенного текста ─────────────────────────────────
    if (this.opts.selectionPreview?.trim()) {
      const preview = contentEl.createDiv({ cls: "ai-hub-context-preview" });
      preview.setText(
        this.opts.selectionPreview.trim().slice(0, 160) +
        (this.opts.selectionPreview.length > 160 ? "…" : ""),
      );
    }

    // ── Quick chips ────────────────────────────────────────────────
    const chipsData =
      this.opts.mode === "selection"
        ? [
          tr("Улучши стиль"),
          tr("Сократи"),
          tr("Объясни"),
          tr("Переведи на EN"),
          tr("Исправь ошибки"),
        ]
        : [tr("Добавь резюме"), tr("Дополни идеи"), tr("Структурируй"), tr("Добавь теги")];

    const chipsRow = contentEl.createDiv({ cls: "ai-hub-chips" });
    for (const action of chipsData) {
      const chip = chipsRow.createEl("button", {
        cls: "ai-hub-chip",
        text: action,
      });
      chip.setAttribute("type", "button");
      chip.addEventListener("click", () => this.submit(action));
    }

    // ── Textarea ───────────────────────────────────────────────────
    const textarea = contentEl.createEl("textarea", {
      cls: "ai-hub-prompt-textarea",
      attr: {
        placeholder: this.placeholder,
        rows: "4",
        maxlength: String(this.maxLength),
        "aria-label": tr("Введите запрос к AI"),
        "aria-multiline": "true",
      },
    });
    if (this.opts.lastPrompt) {
      textarea.value = this.opts.lastPrompt;
    }

    // ── Счётчик символов ──────────────────────────────────────────
    const charRow = contentEl.createDiv({ cls: "ai-hub-char-row" });
    const updateCounter = () => {
      const len = textarea.value.length;
      charRow.setText(`${len} / ${this.maxLength}`);
      charRow.toggleClass("ai-hub-char-warn", len > this.maxLength * 0.85);
    };
    updateCounter();
    textarea.addEventListener("input", updateCounter);

    // ── Footer: подсказка + кнопки ────────────────────────────────
    const footer = contentEl.createDiv({ cls: "ai-hub-prompt-footer" });

    const hint = footer.createSpan({ cls: "ai-hub-hint" });
    hint.setText(tr("⌘/Ctrl+Enter — отправить · Esc — отмена"));

    const btnGroup = footer.createDiv({ cls: "ai-hub-btn-group" });

    new ButtonComponent(btnGroup)
      .setButtonText(tr("Отмена"))
      .onClick(() => this.submit(null));

    new ButtonComponent(btnGroup)
      .setIcon("send")
      .setButtonText(tr("Отправить"))
      .setTooltip("Ctrl+Enter")
      .setCta()
      .onClick(() => this.submit(textarea.value));

    // ── Фокус и клавиши ───────────────────────────────────────────
    window.setTimeout(() => {
      textarea.focus();
      if (this.opts.lastPrompt) textarea.select();
    }, 50);

    textarea.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        this.submit(textarea.value);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.submit(null);
      }
    });
  }

  private submit(value: string | null) {
    if (this.resolved) return;
    this.resolved = true;
    const trimmed = value?.trim() || null;
    this.resolve(trimmed);
    this.close();
  }

  onClose() {
    if (!this.resolved) {
      this.resolved = true;
      this.resolve(null);
    }
    this.contentEl.empty();
  }
}

// === БАТЧ-МОДАЛКА ===
export class BatchProcessModal extends Modal {
  plugin: AIHubPlugin;
  filterFolder = "";
  filterTags = "";
  filterDateFrom = "";
  filterDateTo = "";
  private countElement: HTMLElement | null = null;
  private previewListEl: HTMLElement | null = null;
  private previewToggleIconEl: HTMLElement | null = null;
  private filterPillsEl: HTMLElement | null = null;
  private previewOpen = false;
  private preparing?:AbortController;

  constructor(app: App, plugin: AIHubPlugin) {
    super(app);
    this.plugin = plugin;
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ai-hub-modal-content");

    this.renderHeader(contentEl);
    new ButtonComponent(contentEl).setIcon("history").setButtonText(batchLabel("История запусков","Run history")).onClick(()=>{
      this.close();new BatchRunModal(this.app,this.plugin.batch,()=>new BatchProcessModal(this.app,this.plugin).open()).open();
    });
    this.renderFilters(contentEl);
    this.renderPresets(contentEl);
    this.renderCustomPrompt(contentEl);
    this.renderFooter(contentEl);

    this.updateCount();
  }

  private renderHeader(container: HTMLElement) {
    const header = container.createDiv({ cls: "ai-hub-modal-header" });

    const h2 = header.createEl("h2", { cls: "ai-hub-modal-h2" });

    const titleRow = h2.createDiv({ cls: "ai-hub-title-row" });
    const iconSpan = titleRow.createSpan({ cls: "ai-hub-accent-icon" });
    setIcon(iconSpan, "package");
    titleRow.createSpan({ text: tr("Массовый аудит") });

    // Живой счётчик прямо в шапке
    this.countElement = h2.createSpan({
      cls: "ai-hub-count-live empty",
      text: tr("0 заметок"),
    });

    header.createEl("p", {
      text: tr("Шаг 1: настрой фильтры · Шаг 2: выбери действие"),
    });
  }

  private renderFilters(container: HTMLElement) {
    // Шаг 1 лейбл
    const stepLabel = container.createDiv({ cls: "ai-hub-step-label" });
    stepLabel.createSpan({ text: tr("Шаг 1 — Фильтры") });

    const filtersDiv = container.createDiv({ cls: "ai-hub-filters" });

    const addIconedSetting = (name: string, icon: string): Setting => {
      const s = new Setting(filtersDiv).setName("");
      const nameEl = s.nameEl;
      const iconSpan = nameEl.createSpan({ cls: "ai-hub-accent-icon" });
      setIcon(iconSpan, icon);
      nameEl.createSpan({ text: ` ${name}` });
      return s;
    };

    addIconedSetting(tr("Папка"), "folder").addDropdown((dropdown) => {
      dropdown.addOption("", tr("Все папки"));
      for (const folder of this.collectFolders()) {
        dropdown.addOption(folder, folder);
      }
      dropdown.setValue(this.filterFolder);
      dropdown.onChange((v) => {
        this.filterFolder = v;
        this.updateCount();
      });
    });

    addIconedSetting(tr("Теги"), "tag").addText((text) => {
      text.inputEl.setAttribute("aria-label", tr("Теги через запятую"));
      text
        .setPlaceholder("tag1, tag2")
        .setValue(this.filterTags)
        .onChange((v) => {
          this.filterTags = v;
          this.updateCount();
        });
    });

    addIconedSetting(tr("С"), "calendar").addText((text) => {
      text.inputEl.type = "date";
      text.setValue(this.filterDateFrom).onChange((v) => {
        this.filterDateFrom = v;
        this.updateCount();
      });
    });

    addIconedSetting(tr("По"), "calendar").addText((text) => {
      text.inputEl.type = "date";
      text.setValue(this.filterDateTo).onChange((v) => {
        this.filterDateTo = v;
        this.updateCount();
      });
    });

    // Активные пилюли фильтров
    this.filterPillsEl = container.createDiv({ cls: "ai-hub-filter-pills" });

    // Превью файлов (сворачиваемое)
    const previewWrap = container.createDiv({ cls: "ai-hub-file-preview" });
    const toggle = previewWrap.createDiv({ cls: "ai-hub-preview-toggle" });
    this.previewToggleIconEl = toggle.createSpan({
      cls: "ai-hub-preview-icon",
    });
    setIcon(this.previewToggleIconEl, "chevron-right");
    toggle.createSpan({ text: tr("Показать файлы") });

    this.previewListEl = previewWrap.createDiv({ cls: "ai-hub-preview-list" });
    this.previewListEl.addClass("ai-hub-hidden");

    toggle.addEventListener("click", () => {
      this.previewOpen = !this.previewOpen;
      if (this.previewListEl) {
        this.previewListEl.toggleClass("ai-hub-hidden", !this.previewOpen);
      }
      if (this.previewToggleIconEl) {
        this.previewToggleIconEl.classList.toggle("open", this.previewOpen);
        setIcon(
          this.previewToggleIconEl,
          this.previewOpen ? "chevron-down" : "chevron-right",
        );
      }
      // Обновляем список только при открытии
      if (this.previewOpen) this.renderPreviewList();
    });
  }

  private renderPreviewList() {
    if (!this.previewListEl) return;
    this.previewListEl.empty();
    const files = this.getFilesToProcess();
    const MAX_SHOW = 30;
    files.slice(0, MAX_SHOW).forEach((f) => {
      this.previewListEl!.createDiv({
        cls: "ai-hub-preview-item",
        text: f.path,
      });
    });
    if (files.length > MAX_SHOW) {
      this.previewListEl.createDiv({
        cls: "ai-hub-preview-more",
        text: `…и ещё ${files.length - MAX_SHOW} файлов`,
      });
    }
    if (files.length === 0) {
      this.previewListEl.createDiv({
        cls: "ai-hub-preview-more",
        text: tr("Нет файлов, подходящих под фильтры"),
      });
    }
  }

  private collectFolders(): string[] {
    const folderSet = new Set<string>();
    for (const f of this.app.vault.getMarkdownFiles()) {
      const parts = f.path.split("/");
      if (parts.length <= 1) continue;
      let cur = "";
      for (let i = 0; i < parts.length - 1; i++) {
        cur = cur ? `${cur}/${parts[i]}` : parts[i];
        if (!cur.startsWith(".")) folderSet.add(cur);
      }
    }
    return Array.from(folderSet).sort();
  }

  private renderPresets(container: HTMLElement) {
    const stepLabel = container.createDiv({ cls: "ai-hub-step-label" });
    stepLabel.createSpan({ text: tr("Шаг 2 — Выберите действие") });
    const grid = container.createDiv({ cls: "ai-hub-grid" });

    BATCH_PRESETS.forEach((p: BatchPreset, index) => {
      const card = grid.createDiv({ cls: "ai-hub-card" });
      card.setAttribute("tabindex", "0");
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", `Пресет: ${p.title} — ${p.desc}`);

      const iconDiv = card.createDiv({ cls: "ai-hub-card-icon" });
      setIcon(iconDiv, p.icon);

      card.createDiv({ text: tr(p.title), cls: "ai-hub-card-title" });
      card.createDiv({ text: tr(p.desc), cls: "ai-hub-card-desc" });

      card.addEventListener("click", () => {
        void this.confirmAndRun(tr(p.prompt), tr(p.title), p.append, batchIds[index]);
      });
      card.addEventListener("keydown", (e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          void this.confirmAndRun(tr(p.prompt), tr(p.title), p.append, batchIds[index]);
        }
      });
    });
    new ButtonComponent(container).setIcon("list-plus").setButtonText(batchLabel("Дополнить существующие карточки","Supplement existing cards"))
      .onClick(()=>void this.confirmAndRun(tr("@flashcards_prompt"),"",true,"recall",true));
  }

  private renderCustomPrompt(container: HTMLElement) {
    const stepLabel = container.createDiv({ cls: "ai-hub-step-label" });
    stepLabel.createSpan({ text: tr("или свой промпт") });
    const customArea = container.createDiv({ cls: "ai-hub-custom-prompt" });

    const textarea = customArea.createEl("textarea", {
      attr: {
        placeholder: tr("Введите инструкцию для AI..."),
        "aria-label": tr("Собственный промпт для обработки заметок"),
        rows: "3",
      },
    });

    new Setting(customArea).addButton((btn) =>
      btn
        .setButtonText(tr("Запустить"))
        .setIcon("play")
        .setCta()
        .onClick(() => {
          const v = textarea.value.trim();
          if (v) void this.confirmAndRun(v, "Custom");
          else notify("warning", tr("Введите промпт для обработки"));
        }),
    );
  }

  private renderFooter(container: HTMLElement) {
    const footer = container.createDiv({ cls: "ai-hub-footer-row" });
    new ButtonComponent(footer)
      .setButtonText(tr("Закрыть"))
      .setIcon("x")
      .onClick(() => this.close());
  }

  getFilesToProcess(): TFile[] {
    const tagsToFind = this.filterTags.trim()
      ? this.filterTags
        .split(",")
        .map((t) => t.trim().toLowerCase().replace(/^#/, ""))
        .filter(Boolean)
      : [];
    const dateFromTs = this.filterDateFrom
      ? new Date(this.filterDateFrom).getTime()
      : null;
    const dateToTs = this.filterDateTo
      ? new Date(this.filterDateTo).getTime() + 86_400_000
      : null;
    const targetFolder = this.filterFolder.trim()
      ? this.filterFolder.endsWith("/")
        ? this.filterFolder
        : this.filterFolder + "/"
      : "";

    return this.app.vault.getMarkdownFiles().filter((file) => {
      if(instructionPath(this.app.vault,file.path))return false;
      const path = file.path;
      if (!safeNote(path)) return false;

      if (targetFolder && !path.startsWith(targetFolder)) return false;

      if (tagsToFind.length) {
        const cache = this.app.metadataCache.getFileCache(file);
        const fileTags =
          cache?.tags?.map((t) => t.tag.toLowerCase().replace(/^#/, "")) ?? [];
        if (!tagsToFind.some((t) => fileTags.includes(t))) return false;
      }

      if (dateFromTs !== null && file.stat.mtime < dateFromTs) return false;
      if (dateToTs !== null && file.stat.mtime > dateToTs) return false;

      return true;
    });
  }

  updateCount() {
    const files = this.getFilesToProcess();
    const n = files.length;

    // Живой счётчик в шапке
    if (this.countElement) {
      this.countElement.setText(
        n === 0
          ? tr("0 заметок")
          : `${n} ${n === 1 ? tr("заметка") : n < 5 ? tr("заметки") : tr("заметок")}`,
      );
      this.countElement.classList.toggle("empty", n === 0);
    }

    // Пилюли активных фильтров
    if (this.filterPillsEl) {
      this.filterPillsEl.empty();
      if (this.filterFolder) {
        const pill = this.filterPillsEl.createSpan({
          cls: "ai-hub-filter-pill",
        });
        const ic = pill.createSpan();
        setIcon(ic, "folder");
        pill.createSpan({ text: this.filterFolder });
      }
      if (this.filterTags.trim()) {
        const pill = this.filterPillsEl.createSpan({
          cls: "ai-hub-filter-pill",
        });
        const ic = pill.createSpan();
        setIcon(ic, "tag");
        pill.createSpan({ text: this.filterTags });
      }
      if (this.filterDateFrom || this.filterDateTo) {
        const pill = this.filterPillsEl.createSpan({
          cls: "ai-hub-filter-pill",
        });
        const ic = pill.createSpan();
        setIcon(ic, "calendar");
        const range = [this.filterDateFrom, this.filterDateTo]
          .filter(Boolean)
          .join(" — ");
        pill.createSpan({ text: range });
      }
    }

    // Обновляем превью если оно открыто
    if (this.previewOpen) this.renderPreviewList();
  }

  private async confirmAndRun(prompt:string, _actionName:string, _append=false, id:Operation="batch-custom", supplement=false) {
    if(this.preparing)return;
    const files=this.getFilesToProcess();
    if (!files.length) { notify("warning",tr("Нет заметок под эти фильтры")); return; }
    const controller=new AbortController();this.preparing=controller;
    try {
      const plan=await this.plugin.batch.prepare(files,prompt,id,supplement,undefined,controller.signal);
      if (!this.contentEl.isConnected) return;
      this.close();
      new BatchRunModal(this.app,this.plugin.batch,()=>new BatchProcessModal(this.app,this.plugin).open(),undefined,plan).open();
    } catch (e) {
      if(controller.signal.aborted)return;
      new Notice(batchLabel("Подготовка остановлена. Проверьте подключение, инструкцию и выбранные файлы.","Preparation stopped. Check the connection, instruction and selected files.")+" ("+(e instanceof Error && ["source","editor","capacity","card-limit","scope","provider"].includes(e.message) ? e.message : "unavailable")+")");
    } finally {this.preparing=undefined;}
  }

  onClose() {
    this.preparing?.abort();this.contentEl.empty();
  }
}

// ─────────────────────────────────────────────────────────────────────
//  Модальное окно выбора режима аудита
// ─────────────────────────────────────────────────────────────────────
class AuditModeModal extends Modal {
  // Присваивается в onOpen из общего экземпляра плагина
  private index!: NoteIndexManager;
  private files: TFile[] = [];

  constructor(
    app: App,
    private plugin: AIHubPlugin,
  ) {
    super(app);
  }

  async onOpen() {
    this.titleEl.setText(tr("Аудит хранилища"));
    this.modalEl.addClass("ai-hub-audit-modal");
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ai-hub-modal-content");

    // Шапка
    const header = contentEl.createDiv({ cls: "ai-hub-modal-header" });
    const h2 = header.createEl("h2");
    const iconSpan = h2.createSpan({ cls: "ai-hub-accent-icon" });
    setIcon(iconSpan, "microscope");
    h2.createSpan({ text: tr("Выберите режим аудита") });
    header.createEl("p", {
      text: tr("Каждый режим оптимизирован под свою задачу"),
    });

    // Берём общий экземпляр индекса плагина (уже загружен) и считаем статистику
    this.index = await this.plugin.getIndex();
    this.files = collectDeepAuditFiles(this.app);

    const stats = this.index.stats(this.files);

    // Блок текущего состояния индекса
    const statusCard = contentEl.createDiv({ cls: "ai-hub-status-card" });

    const statusRow = statusCard.createDiv({ cls: "ai-hub-index-status-row" });
    const sIcon = statusRow.createSpan({ cls: "ai-hub-accent-color" });
    setIcon(sIcon, "database");
    statusRow.createSpan({ text: tr("Состояние индекса") });

    const grid = statusCard.createDiv({ cls: "ai-hub-stat-grid" });

    const addStat = (label: string, value: string | number, color?: string) => {
      const row = grid.createDiv({ cls: "ai-hub-stat-grid-row" });
      row.createSpan({ text: label });
      const val = row.createSpan({ text: String(value) });
      if (color) {
        val.addClass("ai-hub-stat-val-colored");
        val.setCssProps({ "--ai-stat-color": color });
      } else {
        val.addClass("ai-hub-stat-val");
      }
    };

    addStat(tr("Всего заметок"), stats.total);
    addStat(
      tr("В индексе (актуальные)"),
      stats.fresh,
      "var(--color-green,#4caf50)",
    );
    addStat(
      tr("Изменились"),
      stats.stale,
      stats.stale > 0 ? "var(--text-warning,orange)" : undefined,
    );
    addStat(
      tr("Новые (не в индексе)"),
      stats.unseen,
      stats.unseen > 0 ? "var(--interactive-accent)" : undefined,
    );
    addStat(tr("Последний запуск"), this.index.getUpdatedAt() || tr("никогда"));

    const model = auditModeViewModel(stats);
    contentEl.createEl("p", { text: model.context, cls: "ai-hub-audit-context" });
    const modesGrid = contentEl.createDiv({ cls: "ai-hub-audit-modes" });
    for (const card of model.cards) this.createModeCard(modesGrid, {
      icon: card.mode === "changes" ? "scan-text" : card.mode === "full" ? "refresh-cw" : "brain",
      title: card.title, subtitle: card.subtitle, badge: card.work, lines: card.lines,
      disabled: card.count === 0,
      onClick: () => {
        this.close();
        if (card.mode === "overview") void this.plugin.runDeepVaultAudit();
        else void this.plugin.runSingleAudit(this.index, card.mode === "changes");
      },
    });
  }

  private createModeCard(
    container: HTMLElement,
    opts: {
      icon: string;
      title: string;
      badge: string;
      subtitle: string;
      disabled: boolean;
      lines: string[];
      onClick: () => void;
    },
  ): void {
    const card = container.createDiv({ cls: "ai-hub-card ai-hub-audit-mode" });
    card.setAttribute("tabindex", "0");
    card.setAttribute("aria-disabled", String(opts.disabled));
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", tr("Режим: {m}", { m: opts.title }));

    // Иконка + заголовок
    const topRow = card.createDiv({ cls: "ai-hub-card-top" });
    const iconEl = topRow.createDiv({ cls: "ai-hub-card-icon" });
    setIcon(iconEl, opts.icon);

    const badge = topRow.createSpan({
      text: opts.badge,
      cls: "ai-hub-card-badge",
    });
    badge.addClass("ai-hub-audit-count");

    card.createDiv({ text: opts.title, cls: "ai-hub-card-title" });

    card.createEl("p", { text: opts.subtitle, cls: "ai-hub-card-desc" });

    // Список особенностей
    const ul = card.createEl("ul", { cls: "ai-hub-card-ul" });
    for (const line of opts.lines) {
      ul.createEl("li", { text: line });
    }

    card.addEventListener("click", () => { if (!opts.disabled) opts.onClick(); });
    card.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!opts.disabled) opts.onClick();
      }
    });
  }

  onClose() {
    this.contentEl.empty();
  }
}

// Алиас для совместимости
export const AIHubPanelModal = BatchProcessModal;
