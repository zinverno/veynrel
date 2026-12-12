import { hasOnlyKeys, isRecord } from "../../health/domain/validation";
import { recallCheckpoint } from "../cancellation";
import { MAX_NOTE_LENGTH, MAX_RECALL_CARDS, type RecallCardCandidate } from "../domain/card";
import { MAX_RECALL_STORAGE_LENGTH } from "../store/types";
import { exerciseOf } from "../domain/exercise";
import { readWord, WORD } from "../domain/word";
import { asRecord, materialize, sourceLine, WORD_TAG, type RecordData } from "../parser/portable";

export const MAX_IMPORT_BYTES = 256 * 1024;
export const MAX_RECORDS = 500;
export interface Mapping {
  mode: "csv" | "anki" | "veynrel" | "word";
  delimiter: "," | ";" | "\t";
  header: boolean;
  swap: boolean;
  include?: readonly number[];
}

export type Problem = "size" | "csv" | "anki" | "schema" | "record" | "media" | "repeat" | "conflict" | "capacity" | "stale" | "target" | "partial";
export class ImportError extends Error {
  constructor(public problem: Problem, public line?: number) { super(problem); }
}
interface Row { line:number; cells:string[] }
export const size = (text:string) => new TextEncoder().encode(text).length;

/** Two fields only. An explicit quote state prevents malformed suffixes and physical newlines
 * from turning into extra cards. A row is identified by its original first line. */
function readRows(data:string, delimiter:string, firstLine:number): Row[] {
  const rows: Row[] = [];
  let line=firstLine, start=line, field="", quoted=false, closed=false, cells:string[]=[];
  for (let i=0;i<=data.length;i++) {
    const ch = data[i] ?? "\n";
    if (quoted) {
      if (ch === '"') {
        if (data[i+1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        field += ch;
        if (ch === "\n") line++;
      }
      continue;
    }
    if (ch === delimiter || ch === "\n") {
      if (cells.length === 1 && ch === delimiter) throw new ImportError("schema",start);
      if (cells.length || field || closed || ch === delimiter) cells.push(field);
      if (ch === "\n") {
        if (cells.length) {
          if (cells.length !== 2) throw new ImportError("schema",start);
          rows.push({line:start,cells});
          if (rows.length > MAX_RECORDS + 1) throw new ImportError("size",start);
        }
        start=++line;
        cells=[];
      }
      field=""; closed=false;
    } else if (closed) throw new ImportError("csv",start);
    else if (ch === '"') {
      if (field) throw new ImportError("csv",start);
      quoted=true;
    } else field+=ch;
  }
  if (quoted) throw new ImportError("csv",start);
  return rows;
}

function columns(fields:string[]) {
  return ["front|back","question|answer","вопрос|ответ"].includes(fields.map(v=>v.trim().toLowerCase()).join("|"));
}
function table(raw:string, mapping:Mapping) {
  const data = raw.replace(/^\uFEFF/u,"").replace(/\r\n?/gu,"\n");
  if (mapping.mode === "word") return [{line:1,cells:["word",data]}];
  let delimiter = mapping.mode === "veynrel" ? "," : mapping.delimiter;
  let first = 0;
  const lines = data.split("\n");
  if (mapping.mode === "anki") {
    const keys = new Set<string>();
    while (lines[first]?.startsWith("#")) {
      const match = /^#(separator|html|columns):(.+)$/iu.exec(lines[first]);
      const key = match?.[1].toLowerCase();
      if (!match || !key || keys.has(key)) throw new ImportError("anki",first+1);
      keys.add(key);
      const value = match[2].trim();
      if (key === "separator") {
        const d = new Map<string,Mapping["delimiter"]>([["tab","\t"],["comma",","],["semicolon",";"]]).get(value.toLowerCase());
        if (!d) throw new ImportError("anki",first+1);
        delimiter = d;
      } else if (key === "html" ? value.toLowerCase() !== "false" : !columns(value.split(delimiter))) {
        throw new ImportError("anki",first+1);
      }
      first++;
    }
  }
  const rows=readRows(lines.slice(first).join("\n"),delimiter,first+1);
  if (mapping.mode === "veynrel") {
    if (rows.shift()?.cells.join(",") !== "veynrel-v1,record") throw new ImportError("schema",1);
  } else if (mapping.mode === "csv" && mapping.header) {
    if (!columns(rows.shift()?.cells ?? [])) throw new ImportError("schema",1);
  } else if (rows[0] && (columns(rows[0].cells) || rows[0].cells[0] === "veynrel-v1")) {
    throw new ImportError("schema",rows[0].line);
  }
  if (!rows.length) throw new ImportError("schema");
  if (rows.length>MAX_RECORDS) throw new ImportError("size");
  return rows;
}

function record(row:Row, mapping:Mapping): RecordData {
  const [a,b]=row.cells;
  if (mapping.mode === "word") return { type:"word",tags:[WORD_TAG],value:readWord(JSON.parse(b)) };
  if (mapping.mode === "veynrel") {
    const x:unknown = JSON.parse(b);
    if ((a !== "pair" && a !== "exercise" && a !== "word") ||
        !isRecord(x) || !hasOnlyKeys(x,["value","tags"]) || !Array.isArray(x.tags)) throw new ImportError("schema",row.line);
    return { type:a,tags:x.tags as string[],value:x.value };
  }
  const [front,back] = (mapping.swap ? [b,a] : [a,b]).map(v=>v.replace(/\n/gu," ").trim());
  return { type:"pair",tags:["flashcards/import"],value:{ front,back } };
}

function checkText(data:RecordData) {
  // Check decoded strings as well, including JSON escape sequences from a portable CSV.
  const scan = (x:unknown):void => {
    if (typeof x === "string" && /<\/?[a-z!][^>]*>|\[sound:|\{\{|\[\[|\]\(|(?:https?|file|javascript|data):|\u202e|\u202d|[\ud800-\udfff]/iu.test(x)) throw new ImportError("media");
    if (Array.isArray(x)) x.forEach(scan);
    else if (isRecord(x)) for (const v of Object.values(x)) scan(v);
  };
  scan(data.value);
}

const clean = (s:string) => s.normalize("NFC").trim().replace(/\s+/gu," ");
function keys(card:RecallCardCandidate) {
  const item = exerciseOf(card);
  const scope = [card.kind,card.vocabulary?.language.toLowerCase(),card.vocabulary?.translationLanguage.toLowerCase(),card.vocabulary?.direction];
  const prompt = JSON.stringify([...scope,clean(item?.prompt ?? card.question)]);
  const answers = JSON.stringify((item?.answers ?? [card.answer]).map(clean).sort());
  const ids = [prompt];
  if (item?.match && card.question.startsWith(WORD)) {
    const word = readWord(JSON.parse(card.answer.slice(WORD.length)));
    ids.push(JSON.stringify(["word",word.id,word.senses[0].id,card.vocabulary?.direction]));
  }
  return {ids, value:JSON.stringify([prompt,answers])};
}

export interface ImportRow {
  line:number;
  problem?: Problem;
  path?: string;
  normalized?: boolean;
  cards: RecallCardCandidate[];
}

export async function inspectTable(raw:string, mapping:Mapping, inventory:readonly RecallCardCandidate[], signal?:AbortSignal, units=0) {
  if (!raw || raw.startsWith("PK\u0003\u0004") || raw.length>MAX_IMPORT_BYTES || size(raw)>MAX_IMPORT_BYTES || raw.includes("\0")) throw new ImportError("size");
  const source=table(raw,mapping);
  const pick=mapping.include && new Set(mapping.include);
  if (pick && (!pick.size || pick.size!==mapping.include?.length ||
      source.filter(row=>pick.has(row.line)).length!==pick.size)) throw new ImportError("schema");
  const taken = new Map<string,{ value:string;path?:string }>();
  for (let i=0;i<inventory.length;i++) {
    await recallCheckpoint(signal,i+1);
    const card = inventory[i], {ids,value} = keys(card);
    for (const id of ids) taken.set(id,{value,path:card.path});
  }
  const rows:ImportRow[] = [], lines:string[]=[];
  let count=0;
  for (const row of source) {
    if (pick && !pick.has(row.line)) continue;
    await recallCheckpoint(signal,rows.length+1);
    const outcome:ImportRow={line:row.line,cards:[]};
    rows.push(outcome);
    try {
      const data = record(row,mapping);
      const cards = materialize("Preview.md",data);
      checkText(data);
      outcome.normalized = (mapping.mode === "csv" || mapping.mode === "anki") && row.cells.some(s=>s.trim()!==s || s.includes("\n"));
      const entries = cards.map(keys);
      const local = new Set<string>();
      for (const {ids,value} of entries) for (const id of ids) {
        const prior = taken.get(id);
        if (prior) {
          outcome.path=prior.path;
          throw new ImportError(prior.value === value ? "repeat" : "conflict");
        }
        if (local.has(id)) throw new ImportError("conflict");
        local.add(id);
      }
      for (const {ids,value} of entries) for (const id of ids) taken.set(id,{value});
      lines.push(sourceLine(data));
      outcome.cards = cards;
      count+=cards.length;
    } catch (e) { outcome.problem = e instanceof ImportError ? e.problem : "record"; }
  }
  const content="## Flashcards\n\n"+lines.join("\n")+"\n";
  // Reserve the generated path, new schedule and lifecycle fields before touching Markdown.
  const projected = rows.reduce((total,row) => total + row.cards.reduce((n,c)=>n+JSON.stringify(c).length+1024,0),units);
  if (projected>MAX_RECALL_STORAGE_LENGTH || inventory.length + count>MAX_RECALL_CARDS || size(content)>MAX_NOTE_LENGTH) throw new ImportError("capacity");
  return {rows,content,count,excluded:source.length-rows.length};
}

/** Each data cell is a JSON object; even formula-like fields are nested behind a literal '{'. */
export function exportTable(cards:readonly RecallCardCandidate[]) {
  if (!cards.length || cards.length>MAX_RECORDS) throw new ImportError("size");
  const lines=["veynrel-v1,record"];
  for (let i=0;i<cards.length;i++) {
    const card=cards[i], line=i+2;
    try {
      const data=asRecord(card);
      const [copy]=materialize(card.sourceKey,data);
      if (copy.fingerprint !== card.fingerprint) throw new ImportError("record");
      checkText(data);
      // Also prevent a spreadsheet configured for semicolons from seeing a second formula cell.
      const payload=JSON.stringify({tags:data.tags,value:data.value}).replace(/;/gu,"\\u003b");
      lines.push(data.type+',"'+payload.replace(/"/gu,'""')+'"');
    } catch (error) { throw new ImportError(error instanceof ImportError ? error.problem : "record",line); }
  }
  const text=lines.join("\r\n")+"\r\n";
  if (size(text)>MAX_IMPORT_BYTES) throw new ImportError("size");
  return text;
}
