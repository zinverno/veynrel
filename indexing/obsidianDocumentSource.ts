import { indexProtectionHeader } from "../chunking/markdownChunker";
import { protectedMarkdownContent } from "../utils/protectedMarkdown";
import { instructionPath } from "../utils/knowledgeScope";
import { TFile } from "obsidian";
import type { CachedMetadata, TAbstractFile } from "obsidian";
import { IndexingSourceError } from "./errors";
import type { IndexDocumentInput, MarkdownDocumentSource } from "./types";

export interface ObsidianMarkdownSourceApp {
  vault: {
    getMarkdownFiles(): TFile[];
    getFileByPath?(path:string):TFile|null;
    getAbstractFileByPath?(path: string): TAbstractFile | null;
    read?(file: TFile): Promise<string>;
    cachedRead(file: TFile): Promise<string>;
  };
  metadataCache: {
    getFileCache(file: TFile): CachedMetadata | null;
  };
}

export function isMarkdownPath(path: string): boolean {
  return path.toLowerCase().endsWith(".md");
}

export function isMarkdownTFile(file: TAbstractFile): file is TFile {
  return (
    file instanceof TFile &&
    file.extension.toLowerCase() === "md" &&
    isMarkdownPath(file.path)
  );
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export class ObsidianMarkdownDocumentSource
  implements MarkdownDocumentSource
{
  constructor(private readonly app: ObsidianMarkdownSourceApp) {}

  async readAll(): Promise<IndexDocumentInput[]> {
    const files = [...this.app.vault.getMarkdownFiles()]
      .filter((file) => isMarkdownPath(file.path) && !instructionPath(this.app.vault,file.path))
      .sort((left, right) => compareStrings(left.path, right.path));
    return this.readFiles(files);
  }

  async readPaths(paths: readonly string[]): Promise<{
    documents: IndexDocumentInput[];
    missingPaths: string[];
  }> {
    let filesByPath: Map<string,TFile> | undefined;
    const findFile=(path:string)=>{
      if(this.app.vault.getFileByPath)return this.app.vault.getFileByPath(path);
      const direct=this.app.vault.getAbstractFileByPath?.(path);
      if(direct)return direct;
      filesByPath??=new Map(this.app.vault.getMarkdownFiles().map(file=>[file.path,file]));
      return filesByPath.get(path);
    };
    const documents: IndexDocumentInput[] = [];
    const missingPaths: string[] = [];
    const uniquePaths = [...new Set(paths)].sort(compareStrings);
    for (const path of uniquePaths) {
      const file = findFile(path);
      if (!file || !isMarkdownTFile(file) || instructionPath(this.app.vault,path)) {
        missingPaths.push(path);
        continue;
      }
      const document = await this.readFile(file);
      if (document) documents.push(document);
      else missingPaths.push(path);
    }
    return { documents, missingPaths };
  }

  private async readFiles(
    files: readonly TFile[],
  ): Promise<IndexDocumentInput[]> {
    const documents: IndexDocumentInput[] = [];
    for (const file of files) {
      const document = await this.readFile(file);
      if (document) documents.push(document);
    }
    return documents;
  }

  private async readFile(file: TFile): Promise<IndexDocumentInput | null> {
    try {
      const { vault } = this.app;
      const path = file.path, mtime = file.stat?.mtime, size = file.stat?.size;
      const isCurrent = () => file.path === path && file.stat?.mtime === mtime && file.stat?.size === size &&
        (!vault.getFileByPath || vault.getFileByPath(path) === file);
      const content = await vault.cachedRead(file);
      if (!isCurrent()) throw new IndexingSourceError("Source changed during read.");
      if (protectedMarkdownContent(indexProtectionHeader(content)) || instructionPath(this.app.vault, file.path)) return null;
      const cache = this.app.metadataCache.getFileCache(file);
      // mtime and size can survive a replacement. Vault.read bypasses cachedRead.
      const verifyCurrent = vault.read && (async () => {
        try {
          return isCurrent() && !instructionPath(vault, path) &&
            await vault.read!(file) === content && isCurrent();
        } catch { return false; }
      });
      return { path, content, cache, isCurrent, verifyCurrent };
    } catch {
      throw new IndexingSourceError(
        `Failed to read Markdown document "${file.path}".`,
      );
    }
  }
}
