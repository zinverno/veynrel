import { beforeEach, describe, expect, it, vi } from "vitest";
import { TFile } from "obsidian";
import { ObsidianMarkdownDocumentSource } from "./obsidianDocumentSource";
import { protectedMarkdownContent } from "../utils/protectedMarkdown";

const yaml = vi.hoisted(() => ({ parse: vi.fn<(text: string) => unknown>() }));
vi.mock("obsidian", () => ({
  TFile: class {},
  getFrontMatterInfo(text: string) {
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(text);
    return { exists: !!match, frontmatter: match?.[1] ?? "" };
  },
  parseYaml: yaml.parse,
}));

describe("knowledge source bytes", () => {
  beforeEach(() => yaml.parse.mockReset());
  it.each(["organization-registry", "instructions", "prompt", "report", "organization-report"])(
    "excludes %s for both a full scan and a selected path with stale metadata", async marker => {
      const file = Object.assign(new TFile(), { path: "item.md", extension: "md", stat: {mtime: 1, size: 64} });
      const front = `veynrel-service: ${marker}`;
      const content = `\uFEFF---\r\n${front}\r\n---\r\nPrivate fixture`;
      yaml.parse.mockReturnValue({ "veynrel-service": marker });
      const vault = { getMarkdownFiles: () => [file], getFileByPath: () => file, cachedRead: async () => content };
      const source = new ObsidianMarkdownDocumentSource({ vault, metadataCache: { getFileCache: () => ({}) } });
      await expect(source.readAll()).resolves.toEqual([]);
      await expect(source.readPaths([file.path])).resolves.toEqual({ documents: [], missingPaths: [file.path] });
      expect(yaml.parse).toHaveBeenCalledWith(front);
    }
  );
  it("uses the parsed prompt marker, rejects an uncertain header and keeps ordinary content", () => {
    yaml.parse.mockReturnValueOnce({veynrel_prompt: 1}).mockReturnValueOnce({title: "report"}).mockImplementationOnce(() => { throw Error("malformed"); });
    expect(protectedMarkdownContent("---\nveynrel_prompt: 1\n---\nbody")).toBe(true);
    expect(protectedMarkdownContent("---\ntitle: report\n---\nveynrel-service: report")).toBe(false);
    expect(protectedMarkdownContent("---\ninvalid: [\n---\nbody")).toBe(true);
    expect(protectedMarkdownContent("---\nveynrel-service: report\nbody")).toBe(true);
    expect(protectedMarkdownContent("Plain note mentioning veynrel-service: report")).toBe(false);
  });
  it("invalidates captured eligible text after a file changes or is replaced", async () => {
    const file = Object.assign(new TFile(), { path: "open.md", extension:"md", stat:{mtime:1,size:6} });
    let target = file;
    const source = new ObsidianMarkdownDocumentSource({ vault: { getMarkdownFiles: () => [file], getFileByPath: () => target, cachedRead: async () => "public" }, metadataCache: { getFileCache: () => null } });
    const [snapshot] = await source.readAll();
    expect(snapshot.isCurrent?.()).toBe(true);
    file.stat.mtime++;
    expect(snapshot.isCurrent?.()).toBe(false);
    file.stat.mtime--;
    target = Object.assign(new TFile(), { path: file.path, extension: "md", stat: file.stat });
    expect(snapshot.isCurrent?.()).toBe(false);
  });
});

describe("AV08 · Obsidian 1.15 narrow header recognition", () => {
  it.each(["...", "---  ", "...\t"])("classifies and chunks the same delimited header %s", async end => {
    const { MarkdownChunker } = await import("../chunking/markdownChunker");
    const file = Object.assign(new TFile(), { path: "note.md", extension: "md", stat: {mtime: 1, size: 40} });
    const text = "\uFEFF---  \r\nprivate: hidden\r\n" + end + "\r\nVisible";
    const source = new ObsidianMarkdownDocumentSource({ vault: { getMarkdownFiles: () => [file], getFileByPath: () => file,
      cachedRead: async () => text, read: async () => text }, metadataCache: { getFileCache: () => null } });
    yaml.parse.mockReset().mockReturnValueOnce({private: "hidden"}).mockReturnValueOnce({veynrel_prompt: 1})
      .mockImplementationOnce(() => { throw Error("malformed"); });
    const { documents } = await source.readPaths([file.path]);
    expect(documents).toHaveLength(1);
    expect(yaml.parse).toHaveBeenCalledWith("private: hidden");
    const chunker = new MarkdownChunker();
    const [chunk] = chunker.chunk(documents[0]);
    expect(chunker.outboundText(chunk)).toBe("Visible");
    expect(chunk.source.startOffset).toBe(text.indexOf("Visible"));
    await expect(source.readAll()).resolves.toEqual([]);
    await expect(source.readAll()).resolves.toEqual([]);
  });
  it("detects an uncached, same-stat replacement without a modify event", async () => {
    const file = Object.assign(new TFile(), { path: "open.md", extension:"md", stat:{mtime:1,size:6} });
    let text = "public";
    const source = new ObsidianMarkdownDocumentSource({ vault: {getMarkdownFiles: () => [file],
      getFileByPath: () => file, cachedRead: async () => "public", read: async () => text}, metadataCache: {getFileCache: () => null} });
    const [doc] = await source.readAll();
    await expect(doc.verifyCurrent!()).resolves.toBe(true);
    text = "secret";
    await expect(doc.verifyCurrent!()).resolves.toBe(false);
  });
});
