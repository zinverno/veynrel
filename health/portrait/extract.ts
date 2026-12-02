import { compareStrings } from "../domain/validation";

export type Script = "all" | "cyrillic" | "latin" | "mixed" | "other";
export interface Policy {
  quotes: boolean;
  script: Script;
}
export const limits = { bytes: 1048576, line: 16384, token: 256, fileWords: 32000, corpusWords: 500000, distinctTerms: 100000 };
export type Issue = "syntax" | "limit" | "read" | "metadata" | "excluded" | "tag";
export class ExtractionError extends Error {
  constructor(readonly reason: "syntax" | "limit") {
    super(reason);
  }
}
export interface Contribution {
  words: number;
  // Each posting is a triple of UTF-16 start, exclusive end and zero-based source line.
  terms: Map<string, number[]>;
}
const token = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[-‐‑'’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;
const norm = (text: string) => text.toLowerCase().normalize("NFC");
export function scriptOf(word: string): Script {
  const letters = word.replace(/[^\p{L}]/gu, "");
  if (/^\p{Script=Cyrillic}+$/u.test(letters)) return "cyrillic";
  if (/^\p{Script=Latin}+$/u.test(letters)) return "latin";
  if (/[\p{Script=Cyrillic}\p{Script=Latin}]/u.test(letters)) return "mixed";
  return "other";
}
export const stopwords = new Set(
  (
    "а без бы в во вот для до его её же за и из или к как на не но о об от по при с со то у что это " +
    "a an and are as at be by for from in is it of on or that the this to was with"
  ).split(" ")
);
export const pausePortrait = () => {
  const schedule = typeof window === "undefined" ? setTimeout : window.setTimeout.bind(window);
  return new Promise<void>((resolve) => schedule(resolve, 0));
};
export function check(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
}

export async function extract(text: string, policy: Policy, vocabulary: boolean, signal: AbortSignal): Promise<Contribution> {
  const terms = new Map<string, number[]>();
  let words = 0,
    lineNumber = 0,
    offset = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  let yaml = false,
    fence = "",
    quotedFence = false,
    close = "",
    section = 0,
    slice = performance.now();
  let lazyQuote = false,
    listIndent = -1;
  const fail = (): never => {
    throw new ExtractionError("syntax");
  };
  const post = (key: string, start: number, end: number) => {
    const existing = terms.get(key);
    if (existing) existing.push(start, end, lineNumber);
    else terms.set(key, [start, end, lineNumber]);
  };
  function visible(line: string, start: number, end: number) {
    if (section) return;
    let prev = "",
      pair = "",
      prevAt = 0,
      pairAt = 0,
      last = -1;
    for (const m of line.slice(start, end).matchAll(token)) {
      const raw = m[0],
        at = start + m.index!,
        next = at + raw.length;
      if (raw.length > limits.token) throw new ExtractionError("limit");
      if (!/\p{L}/u.test(raw) || (policy.script !== "all" && scriptOf(raw) !== policy.script)) {
        prev = pair = "";
        continue;
      }
      const key = norm(raw);
      if (++words > limits.fileWords) throw new ExtractionError("limit");
      post(key, offset + at, offset + next);
      if (last < 0 || !/^[ \t]+$/u.test(line.slice(last, at))) prev = pair = "";
      if (pair) post(pair + " " + key, pairAt, offset + next);
      pair = prev && prev + " " + key;
      pairAt = prevAt;
      if (pair) post(pair, pairAt, offset + next);
      prev = key;
      prevAt = offset + at;
      last = next;
    }
  }
  function closingTag(line: string, cursor: number, endTag: string) {
    // Lowercasing an entire Unicode line can change its UTF-16 length.
    for (let at = line.indexOf("<", cursor); at >= 0; at = line.indexOf("<", at + 1)) {
      if (line.slice(at, at + endTag.length).toLowerCase() === endTag) return at;
      const name = endTag.slice(2, -1);
      if (line.slice(at + 1, at + name.length + 1).toLowerCase() === name && /[\s>]/u.test(line[at + name.length + 1] ?? ""))
        fail();
    }
    return -1;
  }
  function inline(line: string, start: number) {
    const special =
      /<!--|%%|!?\[\[|!?\[|[\x60]+|<|(?:[a-z][a-z\d+.-]*:\/\/|mailto:|www\.)[^\s<>]+|#[\p{L}\p{N}_/-]+|\$\$?|\^[\w-]+(?=\s*$)/giu;
    let cursor = start;
    while (cursor < line.length) {
      if (close) {
        const at = close.startsWith("</") ? closingTag(line, cursor, close) : line.indexOf(close, cursor);
        if (at < 0) return;
        cursor = at + close.length;
        close = "";
        continue;
      }
      special.lastIndex = cursor;
      const m = special.exec(line);
      if (!m) {
        visible(line, cursor, line.length);
        return;
      }
      visible(line, cursor, m.index);
      cursor = special.lastIndex;
      const mark = m[0];
      if (mark === "<!--" || mark === "%%") {
        close = mark === "%%" ? "%%" : "-->";
        continue;
      }
      if (mark[0] === "\x60" || mark[0] === "$") {
        let end = line.indexOf(mark, cursor);
        if (mark[0] === "\x60") {
          while (end >= 0 && line[end + mark.length] === "\x60") {
            end += mark.length;
            while (line[end] === "\x60") end++;
            end = line.indexOf(mark, end);
          }
        }
        if (end < 0) fail();
        cursor = end + mark.length;
        continue;
      }
      if (mark.endsWith("[[")) {
        const end = line.indexOf("]]", cursor);
        if (end < 0) fail();
        const value = line.slice(cursor, end);
        if (mark[0] !== "!") {
          const pipe = value.indexOf("|"),
            target = value.split("#")[0];
          if (pipe >= 0) visible(line, cursor + pipe + 1, end);
          else visible(line, cursor + target.lastIndexOf("/") + 1, cursor + (target || value).length);
        }
        cursor = end + 2;
        continue;
      }
      if (mark.endsWith("[")) {
        const end = line.indexOf("]", cursor);
        if (end < 0 || line.slice(cursor, end).includes("[")) fail();
        const suffix = line[end + 1];
        if (suffix === "(") {
          let p = end + 2,
            depth = 1;
          for (; p < line.length && depth; p++) {
            if (line[p] === "\\") p++;
            else if (line[p] === "(") depth++;
            else if (line[p] === ")") depth--;
          }
          if (depth) fail();
          if (mark[0] !== "!") inlineLabel(line, cursor, end);
          cursor = p;
        } else if (suffix === "[") {
          const stop = line.indexOf("]", end + 2);
          if (stop < 0) fail();
          if (mark[0] !== "!") inlineLabel(line, cursor, end);
          cursor = stop + 1;
        } else {
          if (mark[0] !== "!" && line[cursor] !== "^") inlineLabel(line, cursor, end);
          cursor = end + 1;
        }
        continue;
      }
      if (mark === "<") {
        const end = line.indexOf(">", cursor);
        if (end < 0) fail();
        const tag = line.slice(cursor, end);
        const name = /^([a-z][\w-]*)(?:\s|$)/iu.exec(tag)?.[1]?.toLowerCase();
        if (name && !tag.endsWith("/") && !["br", "hr", "img", "input", "meta", "link", "wbr"].includes(name))
          close = "</" + name + ">";
        else if (!/^(?:\/?[a-z]|!)/iu.test(tag)) fail();
        cursor = end + 1;
      }
    }
  }
  function inlineLabel(line: string, start: number, end: number) {
    if (/[<\x60$]|%%|:\/\//u.test(line.slice(start, end))) fail();
    visible(line, start, end);
  }
  // Keep line terminators in the coordinate space. Setext can terminate an ATX Recall section.
  const lines = /([^\r\n]*)(\r\n|\r|\n|$)/gy;
  while (offset < text.length) {
    check(signal);
    lines.lastIndex = offset;
    const match = lines.exec(text)!;
    const line = match[1],
      next = lines.lastIndex;
    if (line.length > limits.line) throw new ExtractionError("limit");
    if (lineNumber === 0 && /^---[ \t]*$/u.test(line)) yaml = true;
    else if (yaml) {
      if (/^(?:---|\.\.\.)[ \t]*$/u.test(line)) yaml = false;
    } else {
      const quote = /^ {0,3}(?:>[ \t]?)+/u.exec(line);
      const start = quote?.[0].length ?? 0,
        body = line.slice(start);
      const list = /^( *)(?:[-+*]|\d+[.)])[ \t]+/u.exec(body);
      const indented = /^(?: {4}|\t)/u.test(body);
      const nestedList = !!list && listIndent >= 0 && list[1].length >= listIndent && list[1].length < listIndent + 4;
      if (list && (!indented || nestedList)) listIndent = list[0].length;
      else if (body.trim() && !indented) listIndent = -1;
      const continuesQuote: boolean =
        lazyQuote &&
        !quote &&
        !!body.trim() &&
        !/^ {0,3}(?:#{1,6}\s|[-+*]\s|\d+[.)]\s|\x60{3,}|~{3,}|<|(?:[-*_]\s*){3,}$)/u.test(body);
      lazyQuote = !!body.trim() && (!!quote || continuesQuote);
      const marker = /^ {0,3}(\x60{3,}|~{3,})(.*)$/u.exec(fence && !quotedFence ? line : body);
      if (close) inline(line, start);
      else if ((quote || continuesQuote) && !policy.quotes && !fence) {
        /* Excluded block. */
      } else if (fence) {
        if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
      } else if (marker) {
        fence = marker[1];
        quotedFence = !!quote;
      } else if (!indented || nestedList) {
        const heading = /^ {0,3}(#{1,6})[ \t]+(.*)$/u.exec(body);
        const setext = body.trim() && /^ {0,3}(=+|-+)[ \t]*(?:\r|\n|$)/u.exec(text.slice(next, next + limits.line + 2));
        const level = heading?.[1].length ?? (setext ? (setext[1][0] === "=" ? 1 : 2) : 0);
        if (level && level <= section) section = 0;
        const title = heading?.[2].replace(/[ \t]+#+[ \t]*$/u, "").trim();
        if (!section && (title === "Flashcards" || (title === "Vocabulary" && vocabulary))) section = level;
        if (!/^ {0,3}\[[^\]]+\]:/u.test(body) && (!section || /<!--|%%|<[a-z]/iu.test(body))) {
          const prefix = /^(?:\s*(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?| {0,3}#{1,6}[ \t]+)/u.exec(body);
          const callout = quote ? /^\[![\w-]+\][+-]?\s*/u.exec(body) : null;
          inline(line, start + (callout?.[0].length ?? prefix?.[0].length ?? 0));
        }
      }
    }
    offset = next;
    lineNumber++;
    if (performance.now() - slice > 10) {
      await pausePortrait();
      slice = performance.now();
    }
  }
  check(signal);
  if (yaml || fence || close) fail();
  return { terms, words };
}
export interface Rank {
  key: string;
  count: number;
  docs: number;
}
export type Metric = "count" | "docs";
export function rank(rows: Iterable<Rank>, metric: Metric) {
  const second = metric === "count" ? "docs" : "count";
  return Array.from(rows).sort((a, b) => b[metric] - a[metric] || b[second] - a[second] || compareStrings(a.key, b.key));
}
