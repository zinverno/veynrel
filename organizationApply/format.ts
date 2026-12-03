import { parseYaml } from "obsidian";
import type { RouteResult } from "../consolidation/routing";

export function insist(value: unknown, code: string): asserts value {
  if (!value) throw new Error(code);
}
export const byteLength = (text: string) =>
  new TextEncoder().encode(text).length;

/** Insert only declared literals. Never serialize user frontmatter back through a YAML parser. */
export function formatOrganization(
  text: string,
  route: RouteResult,
  template: string,
  title: string,
): string {
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const source = text.slice(bom.length),
    nl = source.includes("\r\n") ? "\r\n" : "\n";
  insist(
    !source.split("\r\n").join("").includes("\r") &&
      !(nl === "\r\n" && source.split(nl).join("").includes("\n")),
    "encoding",
  );
  const lines = source.split(nl),
    has = lines[0] === "---";
  const end = has ? lines.indexOf("---", 1) : 0;
  insist(!/^---[^\S\n]*$/u.test(lines[0]) || has, "yaml");
  insist(!has || end > 0, "yaml");
  const front = has ? lines.slice(1, end) : [],
    body = has ? lines.slice(end + 1).join(nl) : source;
  const keys = new Map<string, number>();
  for (const [i, line] of front.entries()) {
    if (!line.trim() || /^\s*#/u.test(line)) continue;
    const m = /^([\p{L}\p{N}_-]+):(?:\s+(.*))?$/u.exec(line);
    insist(
      m &&
        !keys.has(m[1]) &&
        !["__proto__", "constructor", "prototype", "<<"].includes(m[1]) &&
        !/^[!&*|>{]/u.test(m[2] ?? ""),
      "yaml",
    );
    keys.set(m[1], i);
  }
  const supplied = front.length
    ? (parseYaml(front.join("\n")) as Record<string, unknown> | null)
    : null;
  const props = supplied ?? {};
  for (const [key, value] of Object.entries(props)) {
    if (value !== null && typeof value === "object")
      insist(
        key === "tags" &&
          Array.isArray(value) &&
          value.every((v) => typeof v === "string"),
        "yaml",
      );
  }
  if (route.tags?.length) insist(!keys.has("tag"), "yaml");
  for (const [key, value] of Object.entries(route.properties ?? {})) {
    if (keys.has(key)) insist(props[key] === value, "property");
    else front.push(key + ": " + JSON.stringify(value));
  }
  if (route.tags?.length) {
    const current: unknown = props.tags;
    const tags: unknown[] =
      current === undefined ? [] : Array.isArray(current) ? current : [current];
    insist(
      tags.every(
        (v) => typeof v === "string" && /^[\p{L}\p{N}_/#-]+$/u.test(v),
      ),
      "yaml",
    );
    const add = route.tags.filter((t) => !tags.includes(t));
    if (add.length) {
      const row = "tags: " + JSON.stringify([...tags, ...add]);
      const i = keys.get("tags");
      if (i === undefined) front.push(row);
      else {
        const comment = /\s+#.*$/u.exec(front[i])?.[0] ?? "";
        front[i] = row + comment;
      }
    }
  }
  let result = body;
  if (template) {
    const normalized = template.replace(/\r\n/gu, "\n");
    insist(
      !/\uFEFF|\r|<%|%>|<\/?[a-z]|^---|^\x60\x60\x60/im.test(normalized) &&
        !/[{}]/u.test(normalized.replace(/\{\{(?:title|content)\}\}/gu, "")) &&
        normalized.split("{{content}}").length <= 2,
      "template",
    );
    const pattern = normalized.trimEnd().split("\n").join(nl);
    const heading = pattern
      .split(nl)
      .filter((line) => line.startsWith("# "))
      .map((line) => line.replace(/\{\{title\}\}/gu, () => title));
    insist(!heading.some((line) => body.split(nl).includes(line)), "template");
    const rendered = pattern.replace(
      /\{\{(title|content)\}\}/gu,
      (_token: string, key: string) => (key === "title" ? title : body),
    );
    result = pattern.includes("{{content}}")
      ? rendered
      : rendered + nl + nl + body;
  }
  return (
    bom +
    (has || front.length ? ["---", ...front, "---", ""].join(nl) : "") +
    result
  );
}
