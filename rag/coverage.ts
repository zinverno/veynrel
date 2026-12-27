import type { EvidenceGap, RagTrace } from "./options";
import type { RagRoute, RagSource } from "./types";
import { entities, mentions, normalize } from "./strategy";

export function multipleDetails(question: string): boolean {
  const q = normalize(question);
  if (/\bv?\d+\.\d+\b.{0,30}\bv?\d+\.\d+\b/u.test(q)) return true;
  if (entities(q).some(key => /\d/u.test(key))) return false;
  return /(?:^|[^\p{L}])(?:и|оба|обе|обоих|дв[ае]|and|both|two|each|details)(?!\p{L})/u.test(q);
}

const days = /(?:^|[^\d])(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{2,4}|\d{1,2}\s+(?:янв|фев|мар|апр|мая|май|июн|июл|авг|сен|окт|ноя|дек|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\p{L}*(?:\s+\d{4})?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?)(?!\d)/iu;
const clock = /(?:[01]?\d|2[0-3]):[0-5]\d(?!\d)|\b\d{1,2}\s*(?:am|pm)\b|\d{1,2}\s+час\p{L}*/iu;
const quantity = /(?<![\p{L}\d_.:-])\d+(?:[.,]\d+)?(?![\d_:-])(?:\s*(?:кг|мм|см|мл|л|г|cm|mm|kg|ml|litres?|liters?)(?!\p{L}))?/iu;
const uncertain = /неизвест|не (?:указ|установ|запис|подтверж|зафиксир)|уточня|черновик|неподписан|\b(?:unknown|unrecorded|unspecified|withdrawn|pending|draft|not|never|unconfirmed)\b|(?:^|\s)не\s/u;
const opening = /откр[ыо]|нача[лт]|начин|стартов|\b(?:open(?:s|ed|ing)?|start\w*|begin\w*|began)\b/u;
const closing = /закр[ыо]|заверш|закончи|окончан|\b(?:clos(?:e|es|ed|ing)|end(?:s|ed|ing)?|finish\w*)\b/u;
const actions = [
  /сканир|оцифр|\b(?:scan|digiti[zs])/u, /распис|подпис|\bsign/u, /страхов|\binsur/u,
  /проектир|разработ|конструктор|\bdesign/u, /утверж|утверд|одобр|\bapprov/u,
  /верн|верну|возвра|\breturn/u, /достав|\bdeliver/u, /отправ|\bship/u,
  /переда|\btransfer/u, /получ|принял|\breceiv/u, /зарегистр|\bregister/u,
  /созда|\bcreat/u, /опублик|\bpublish/u, /дежур|\bon duty/u, /\bcatalogu/u,
  /назнач|\bappoint/u, /выда[лн]|\bissu/u,
];

function anchorsFor(question: string) {
  const keys = entities(question);
  if (keys.length) return keys;
  // Only cased names inside the question. Do not equate role names or dates with subjects.
  return Array.from(question.matchAll(/(?<![\p{L}\d])[\p{Lu}][\p{Ll}]{2,}(?:\s+\p{Lu}\p{Ll}{2,})*/gu))
    .filter(x => x.index && !/[.!?]\s*$/u.test(question.slice(0, x.index)))
    .map(x => normalize(x[0])).filter(n => !/^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/u.test(n));
}

function refers(text: string, names: string[]) {
  return names.every(n => /\d/u.test(n) ? entities(text).includes(n) : mentions(text, n));
}

// A record can occupy one line of a note, or one item in a labelled list.
// Ignore repeated boilerplate and the question itself.
function missingItems(q: string, sources: readonly RagSource[]) {
  const match = /(?:\ball|все(?:х|м)?)\s+(\d{1,3})\s+([\p{L}]+)/u.exec(q);
  if (!match || /^(?:минут|час|дн|ден|недел|месяц|год|лет|days?|weeks?|months?|years?|hours?)/u.test(match[2])) return false;
  const topic = entities(q);
  const items = new Set<string>();
  for (const { text } of sources) {
    const value = normalize(text);
    if (!refers(value, topic)) continue;
    for (const line of value.split(/\n|;|[.!]\s+/u)) {
      if (uncertain.test(line) || /\b(?:blank|form|cancelled|void|no)\b|\?|не состоял|отменен/u.test(line)) continue;
      const record = line.replace(/^\s*[-*#]+\s*/u, "").replace(/\s*\^[\w-]+$/u, "")
        .replace(/\s+/gu, " ").trim().replace(/[.!]+$/u, "");
      if (record.length < 5) continue;
      const colon = record.indexOf(": ");
      const label = record.slice(0, colon);
      const relevant = record.includes(match[2].slice(0, 4));
      if (colon > 0 && relevant && !days.test(label)) {
        const list = record.slice(colon + 2).split(/,\s+|\s+and\s+|\s+и\s+/u);
        for (const item of list) if (item) items.add(item);
      } else if (relevant || days.test(record) || /\s-\s|\||^\s*[-*]|\d+\s+\p{L}/u.test(line)) {
        items.add(record);
      }
    }
  }
  return items.size < Number(match[1]);
}

type Support = Pick<RagTrace, "gap" | "conflict">;

/** A conservative warning about the selected passages, never proof of a claim. */
export function support(question: string, route: RagRoute, sources: readonly RagSource[]): Support {
  const q = normalize(question);
  if (route === "overview") return missingItems(q, sources) ? { gap: "records" } : {};
  const time = /во сколько|в котором часу|\b(?:what time|at what hour)\b/u.test(q);
  const date = /какого числа|какую дату|в какой день|когда|каким числом|\b(?:when|what date|which day|on what date)\b/u.test(q);
  const amount = /диаметр|размер|весит|стоимость|масса|длин[ау]|вместимост|\b(?:diameter|price|length|weight|capacity|how much|how many)\b/u.test(q);
  const actor = /фамили|персонально|кто\s|\b(?:who|which company|what company|whose|which team)\b/u.test(q);
  const sequence = /последовательност|порядок затяж|\b(?:torquing order|sequence)\b/u.test(q);
  const cause = /причин|\b(?:reason|cause)s?\b/u.test(q);
  const year = /год[аы]? печати|год издания|\byear of (?:print|publication)/u.test(q);
  const count = /\bnumber of\b|количеств/u.test(q);
  const event = time || date ? opening.test(q) ? opening : closing.test(q) ? closing : undefined : undefined;
  const action = event ?? ((time || date || actor) && actions.find(a => a.test(q)));
  const gap: EvidenceGap | undefined =
    event === opening ? "opening" : event === closing ? "closing" : time ? "time" :
    date || year ? "date" : amount || count ? "measurement" : actor && action ? "role" :
    sequence ? "sequence" : cause ? "cause" : undefined;
  if (!gap) return {};
  const names = anchorsFor(question);
  const months = q.match(/(?:январ|феврал|март|апрел|ма[ейя]|июн|июл|август|сентябр|октябр|ноябр|декабр|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))\p{L}*\s+\d{4}|\b(?:winter|summer|spring|autumn)\b/u);
  const season = months?.[0].split(" ")[0].slice(0, 4);
  const period = months?.[0].match(/\d{4}/u)?.[0];
  const attribute = q.match(/\b(?:equatorial|polar|inner|outer|total|maximum|minimum)\s+(?:diameter|length|price|weight|capacity)\b|внешн\p{L}* диаметр|внутренн\p{L}* диаметр|масс\p{L}* тары|вместимост|диаметр/u)?.[0];
  const compareSubjects = route === "compare" && (amount || count) && names.length > 1;
  const remaining = new Set(compareSubjects ? names : []);
  const claims = new Map<string, { id: string; value: string }>();
  for (const s of sources) {
    for (const raw of s.text.split(/\n|[.!?;]\s+|,\s+(?:а|но|but|while)\s+/iu)) {
      const t = normalize(raw);
      if (uncertain.test(t) || /\?\s*$/u.test(t) || (action && !action.test(t))) continue;
      const subjects = compareSubjects ? names.filter(n => refers(t, [n])) : names;
      if (compareSubjects ? !subjects.length : route !== "links" && !refers(t, names)) continue;
      if (season && !t.includes(season) || period && !t.includes(period)) continue;
      if (attribute && !t.includes(attribute)) continue;
      if (event === opening && closing.test(t) || event === closing && opening.test(t)) continue;
      if (year && !/печат|издан|print|publish/u.test(t)) continue;
      let value: string | undefined;
      if (time) value = raw.match(clock)?.[0];
      else if (date) value = raw.match(days)?.[0].trim();
      else if (year) value = raw.match(/\b\d{4}\b/u)?.[0];
      else if (amount || count) value = raw.replace(days, " ").replace(clock, " ").match(quantity)?.[0] ?? raw.match(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/iu)?.[0];
      else if (sequence && /sequence|torqu|поряд|последователь/u.test(t) && /[\p{L}\d]\s*(?:,|→|->|then)\s*[\p{L}\d]/u.test(t)) return {};
      else if (cause && /(?:причин|из-за|потому что|в связи с|\b(?:because|reason|due to)\b).{3,}/u.test(t)) return {};
      else if (actor && action && !/^(?:кто|who)\s/u.test(t)) {
        const rest = t.split(action);
        if (route === "links" || /\bby\s+\p{L}/u.test(t) || rest[0].trim().length > 2 && !/\b(?:was|is|were|been)\s*$/u.test(rest[0]) ||
          /\p{Ll}\s+\p{Lu}\p{Ll}{2,}/u.test(raw)) return {};
      }
      if (value) {
        for (const subject of subjects) remaining.delete(subject);
        claims.set(normalize(value), { id: s.id, value });
      }
    }
  }
  if (!claims.size || remaining.size) return { gap };
  if (compareSubjects) return {};
  // Do not collapse versions, infer conversions or compare unrelated totals.
  if (claims.size > 1 && (event || year || count || attribute) && !/сравн|измен|разниц|change|compare|before and after/u.test(q)) {
    const pair = [...claims.values()].slice(0, 2);
    if (pair[0].id !== pair[1].id) return { conflict: Object.freeze(pair.map(x => Object.freeze(x))) };
  }
  return {};
}
