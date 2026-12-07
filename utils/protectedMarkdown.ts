import { getFrontMatterInfo, parseYaml } from "obsidian";
import { serviceMarker } from "./knowledgeScope";

interface FrontmatterParser {
  getFrontMatterInfo(text: string): { exists: boolean; frontmatter: string };
  parseYaml(text: string): unknown;
}

/** Classify the actual bytes about to enter a knowledge operation, even when MetadataCache is cold. */
export function protectedMarkdownContent(content: string, parser?: FrontmatterParser): boolean {
  const text = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  if (!/^---[ \t]*(?:\r?\n|$)/u.test(text)) return false;
  try {
    const info = (parser?.getFrontMatterInfo ?? getFrontMatterInfo)(text);
    if (!info.exists) return true;
    const value: unknown = (parser?.parseYaml ?? parseYaml)(info.frontmatter);
    if (value == null) return false;
    if (typeof value !== "object" || Array.isArray(value)) return true;
    const fields = value as Record<string, unknown>;
    return serviceMarker(fields["veynrel-service"]) || fields.veynrel_prompt === 1;
  } catch {
    return true;
  }
}
