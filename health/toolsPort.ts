import type { Finding } from "./domain/finding";
import type { WorkspaceScope } from "./workspace/vaultScope";

/** Existing workflow launchers and read-only saved-cluster availability. */
export interface VeynrelToolsPort {
  openAskVault(): void;
  openAtomization(path?: string): void;
  openLocalLink?(paths: readonly [string, string]): void;
  openStudioNote?(path: string): void;
  openSettings?(): void;
  openDeepAudit(): Promise<void>;
  generateMocs(): Promise<void>;
  captureClassifySelection?():{source:import("../floating/editorSource").EditorSource;release():void}|undefined;
  inboxStatus?(): "idle" | "loading" | "ready" | "setup" | "storage-error" | "pending";
  preparedMove?(): {path: string; destination: string; links: number; open: (refresh: () => void) => void} | undefined;
  mountInbox?(parent:HTMLElement,rules:()=>void):{element:HTMLElement;dispose():void};
  mountClassify?(parent:HTMLElement,rules:()=>void,back:()=>void):{element:HTMLElement;dispose():void;suspend():void;capture(source:import("../floating/editorSource").EditorSource|undefined):void};
  mountVaultRules?(parent:HTMLElement):{element:HTMLElement;dispose():void};
  mountInstructions?(parent:HTMLElement,leaf:object):{element:HTMLElement;dispose():void;selectRecall():void};
  portraitRegistryPath?(): string | null | undefined;
  savedMocClusterCount?(): Promise<number>;
  batchHistory?: { mount(parent:HTMLElement, back:()=>void, id?:string):{element:HTMLElement;dispose():void}; open(id?: string):void; latest():Promise<{id:string;label:string}|undefined> };
  openBatchProcessing(): void;
  runLegacyVaultAudit(): Promise<void>;
  openTagTaxonomy(scope?: WorkspaceScope, findings?: readonly Finding[]): void;
  openOperationHistory(): void;
  openLocalTag?(path?: string): void;
  openLocalNoteRepair?(path: string): void;
}

export type VeynrelToolAction = Exclude<keyof VeynrelToolsPort, "batchHistory" | "captureClassifySelection" | "mountClassify" | "mountInbox" | "inboxStatus" | "preparedMove" | "mountVaultRules" | "mountInstructions" | "portraitRegistryPath" | "savedMocClusterCount" | "openLocalTag" | "openLocalNoteRepair" | "openLocalLink" | "openStudioNote" | "openSettings">;
