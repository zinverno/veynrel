import { isRecallPath } from "../../recall/domain/identity";
import { instructionPath } from "../../utils/knowledgeScope";
import { parseYaml } from "obsidian";
import { ConnectionRulesModal } from "./connectionRulesModal";
import { createConnectionRules } from "./connectionRules";
import { WorkbenchData } from "../workbench/workbenchData";
import type { PairReviewPort } from "../workbench/workbenchData";
import type { WorkbenchTagsPort } from "../workbench/workbenchTags";
import { ConnectionComparisonController } from "../connections/connectionComparisonController";
import type { SemanticGlobalMapPort } from "../semanticGlobalMapPort";
import { Notice } from "obsidian";
import type { Plugin } from "obsidian";
import { t } from "../../i18n";
import { HealthPluginController } from "./healthPluginController";
import { openHealthView, VEYNREL_HEALTH_VIEW_TYPE } from "./openHealthView";
import { VeynrelHealthView } from "../ui/VeynrelHealthView";
import type { HealthPreferencesPort } from "../preferences";
import type { SemanticIntelligencePort } from "../semanticIntelligencePort";
import type { SemanticHealthAnalysisPort } from "../semanticHealthAnalysisPort";
import type { DeepIntelligencePort } from "../deepIntelligencePort";
import type { DeepHealthAnalysisPort } from "../deepHealthAnalysisPort";
import { createObsidianRecallProduct } from "../../recall/product/obsidianRecallProduct";
import { RecallHealthAdapter } from "../../recall/product/recallHealthAdapter";
import { openHealthNote } from "./openHealthNote";
import type { RecallProductPort } from "../../recall/product/types";
import type { ConnectPort } from "../connectPort";
import type { RecallAuthoringPort } from "../../recall/product/recallAuthoringPort";
import type { VeynrelToolsPort } from "../toolsPort";
import { createObsidianVaultTopology } from "../topology/obsidianVaultTopology";

import type { SemanticNeighborhoodPort } from "../semanticNeighborhoodPort";

export function registerHealth(plugin: Plugin, tools: VeynrelToolsPort, preferences: HealthPreferencesPort, semantic?: SemanticIntelligencePort,
  semanticAnalysis?: SemanticHealthAnalysisPort, deep?: DeepIntelligencePort, deepAnalysis?: DeepHealthAnalysisPort,
  createAuthoring?: (recall: RecallProductPort) => RecallAuthoringPort, connect?: ConnectPort, neighborhood?: SemanticNeighborhoodPort, globalMap?: SemanticGlobalMapPort, pairReview?: PairReviewPort,
  createTags?: (paths: readonly string[]) => WorkbenchTagsPort) {
  const rules = createConnectionRules(plugin);
  const recall = createObsidianRecallProduct(plugin.app, plugin.manifest.id, (path) => openHealthNote(plugin.app, path), parseYaml,path=>instructionPath(plugin.app.vault,path));
  const authoring = createAuthoring?.(recall);
  const topology = createObsidianVaultTopology(plugin.app);
  const createComparison = (map: SemanticGlobalMapPort): ConnectionComparisonController => new ConnectionComparisonController(map, topology);
  const comparison = globalMap ? createComparison(globalMap) : undefined;
  const controller = new HealthPluginController(plugin.app, plugin.manifest.id, preferences, semanticAnalysis, new RecallHealthAdapter(recall), deepAnalysis);
  let openingInbox=false,openingClassify=false, openingInstructions=false, openingRules=false;
  plugin.registerView(VEYNREL_HEALTH_VIEW_TYPE, (leaf) => {const view=new VeynrelHealthView(leaf, controller, tools, semantic, recall, deep, authoring, connect, topology, neighborhood, globalMap, comparison, pairReview ? { pair: pairReview, create: (scope, graphical = false) => {
    const tags = createTags?.(scope.paths);
    return new WorkbenchData(scope, {
      topology, createSemantic: globalMap?.createScoped ? (scope, selection) => globalMap.createScoped!(scope, selection) : undefined,
      createGlobal: globalMap?.createSession ? () => globalMap.createSession!() : undefined,
      createNeighborhood: neighborhood?.createSession ? () => neighborhood.createSession!() : undefined,
      createComparison, duplicates: semanticAnalysis, tags, rules,
      editRules: tags ? () => { const modal = new ConnectionRulesModal(plugin.app, rules, tags, scope.paths); modal.open(); return () => modal.close(); } : undefined,
      prepareExisting: () => globalMap?.prepareExisting?.() ?? Promise.resolve(), subscribeIndex: semantic ? listener => semantic.subscribe(listener) : undefined,
    }, graphical);
  } } : undefined);if(openingInbox)view.startWithInbox();else if(openingClassify)view.startWithClassify();else if(openingRules)view.startWithRules();else if(openingInstructions)view.startWithInstructions();return view;});
  plugin.register(() => comparison?.dispose());
  plugin.register(() => globalMap?.dispose());
  plugin.register(() => neighborhood?.dispose());
  plugin.register(() => topology.dispose());
  plugin.register(() => controller.dispose());
  plugin.register(() => recall.dispose());
  let opening: Promise<void> | undefined;
  const open = (): Promise<void> => {
    return opening ??= openHealthView(plugin.app.workspace).catch(() => { new Notice(t("@health.open-failed")); }).finally(() => { opening = undefined; });
  };
  plugin.addRibbonIcon("activity", t("@health.title"), open);
  plugin.addCommand({ id: "veynrel-open-health", name: t("@health.command"), callback: open });
  const ws = plugin.app.workspace;
  const reviewNote = (checking: boolean, file = ws.getActiveFile()) => {
    if (!file || !isRecallPath(file.path) || instructionPath(plugin.app.vault,file.path)) return false;
    const path=file.path;
    if (!checking) void open().then(async () => {
      const view=ws.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE)[0]?.view;
      if (view instanceof VeynrelHealthView && file.path === path && plugin.app.vault.getFileByPath(path) === file &&
        !instructionPath(plugin.app.vault, path)) await view.reviewNote(path);
    }).catch(() => { new Notice(t("@health.open-failed")); });
    return true;
  };
  plugin.addCommand({ id: "veynrel-recall-note", name: t("@recall.reviewNote"), checkCallback: checking => reviewNote(checking) });
  plugin.addCommand({ id: "veynrel-open-instructions", name: t("@polish.catalog.instructions"), callback: async () => {
    openingInstructions=true;try {await open();} finally {openingInstructions=false;}
    const view = plugin.app.workspace.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE)[0]?.view;
    if (view instanceof VeynrelHealthView) view.openInstructions();
  } });
  plugin.addCommand({id:"veynrel-open-inbox",name:t("@polish.catalog.material-inbox"),callback:async()=>{
    const ws=plugin.app.workspace,doc=ws.getMostRecentLeaf()?.view.containerEl.ownerDocument;
    let leaf=ws.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE).find(l=>!doc||l.view.containerEl.ownerDocument===doc);
    if(!leaf){leaf=ws.getLeaf("tab");openingInbox=true;try{await leaf.setViewState({type:VEYNREL_HEALTH_VIEW_TYPE,active:true});}finally{openingInbox=false;}}
    await ws.revealLeaf(leaf);if(leaf.view instanceof VeynrelHealthView)leaf.view.openInbox();
  }});
  plugin.addCommand({id:"veynrel-classify-material",name:t("@polish.catalog.classify"),callback:async()=>{
    const ws=plugin.app.workspace,origin=ws.getMostRecentLeaf(),doc=origin?.view.containerEl.ownerDocument;
    const capture=tools.captureClassifySelection?.();
    try {
    let leaf=ws.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE).find(l=>!doc || l.view.containerEl.ownerDocument===doc);
    if(!leaf){leaf=ws.getLeaf("tab");openingClassify=true;
      try{await leaf.setViewState({type:VEYNREL_HEALTH_VIEW_TYPE,active:true});}finally{openingClassify=false;}}
    await ws.revealLeaf(leaf);
    if(leaf.view instanceof VeynrelHealthView)leaf.view.openClassify(capture?.source.current()?capture.source:undefined);
    } finally {capture?.release();}
  }});
  plugin.addCommand({id:"veynrel-open-vault-rules",name:t("@tools.openTagTaxonomy"),callback:async()=>{
    openingRules=true;try{await open();}finally{openingRules=false;}
    const v=plugin.app.workspace.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE)[0]?.view;if(v instanceof VeynrelHealthView)v.openRules();
  }});
  plugin.addCommand({ id: "veynrel-open-portrait", name: t("@polish.catalog.portrait"), callback: async () => {
    await open();
    const view = plugin.app.workspace.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE)[0]?.view;
    if (view instanceof VeynrelHealthView) view.openPortrait();
  } });
  plugin.addCommand({ id: "veynrel-review-vault", name: t("@review.title"), callback: () => {
    void open().then(() => {
      const view = plugin.app.workspace.getLeavesOfType(VEYNREL_HEALTH_VIEW_TYPE)[0]?.view;
      if (view instanceof VeynrelHealthView) view.openReviewVault();
    }).catch(() => { new Notice(t("@health.open-failed")); });
  } });
  return reviewNote;
}
