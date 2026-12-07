import { vi } from "vitest";

// These feature suites use partial Obsidian mocks. Supply only the two host YAML primitives
// to the production source predicate, including real YAML parsing of escaped keys and nested values.
vi.mock("../utils/protectedMarkdown", async original => {
  const actual = await original<typeof import("../utils/protectedMarkdown")>();
  const yaml = await vi.importActual<{ load(text: string): unknown }>("js-yaml");
  const parser = {
    getFrontMatterInfo(text: string) {
      const opening = /^---[ \t]*\r?\n/u.exec(text);
      const offset = opening?.[0].length ?? 0;
      const closing = offset ? /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/mu.exec(text.slice(offset)) : null;
      const end = closing ? offset + closing.index : 0;
      return { exists: !!closing, frontmatter: text.slice(offset, end), from: offset, to: end, contentStart: closing ? end + closing[0].length : 0 };
    },
    parseYaml: (text: string) => yaml.load(text),
  };
  return { ...actual, protectedMarkdownContent: (text: string) => actual.protectedMarkdownContent(text, parser) };
});
