import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";

// Run from the checkout with the private, verified r09-6-1 directory as the sole argument.
const root = process.argv[2];
assert(root);
const load = name => readFile(resolve(root, name), "utf8");
const json = async name => JSON.parse(await load(name));
const hash = text => createHash("sha256").update(text).digest("hex");
const { outputFiles } = await build({ entryPoints: ["classification/contract.ts"], bundle: true, write: false, format: "esm" });
const { groundClassification, validateClassification, catalogOf } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const { rows } = await json("replay.json");
const totals = { saved: rows.length, acceptedStrict: 0, acceptedC1: 0, recoveredRanges: 0, primary: 0, ambiguous: 0, unclassified: 0, historicApply: 0 };
for (const row of rows) {
  const source = await load(row.source_file);
  const response = await load(row.response_file);
  assert.equal(hash(source), row.source_sha256);
  assert.equal(hash(response), row.response_file_sha256);
  const raw = JSON.parse(response).choices[0].message.content;
  assert.equal(hash(raw), row.content_sha256);
  const registry = await load("../" + row.stage + "/baseline/" + row.track + "-registry.md");
  assert.equal(hash(registry), row.registry_sha256);
  const catalog = catalogOf(JSON.parse(registry.split("veynrel-organization\n")[1].split("\n```")[0]).routing);
  const native = await load(row.native_file);
  assert.equal(hash(native), row.native_sha256);
  const receipt = JSON.parse(native);
  assert.deepEqual(receipt.before, receipt.after);
  let strict = true;
  try { validateClassification(raw, source, catalog, []); } catch { strict = false; }
  assert.equal(strict, receipt.row.status === "observed");
  if (strict) { assert.equal(receipt.raw.result.status, "unclassified"); assert.equal(receipt.raw.route, null); totals.acceptedStrict++; }
  const value = groundClassification(raw, source, catalog, []);
  const original = JSON.parse(raw);
  for (const [i, opt] of [value.primary, ...value.alternatives].entries()) {
    if (!opt) continue;
    const before = [original.primary, ...original.alternatives][i];
    for (const [j, e] of opt.evidence.entries()) {
      assert.equal(source.slice(e.start, e.end), e.quote);
      if (before.evidence[j].start !== e.start || before.evidence[j].end !== e.end) totals.recoveredRanges++;
      Object.assign(before.evidence[j], { start: e.start, end: e.end });
    }
  }
  assert.deepEqual(value, original);
  assert.deepEqual(validateClassification(JSON.stringify(value), source, catalog, []), value);
  totals.acceptedC1++;
  totals[value.status === "classified" ? "primary" : value.status]++;
  totals.historicApply += Number(row.native_apply_attempt);
}
assert.deepEqual(Object.values(totals), [14, 8, 14, 9, 4, 2, 8, 0]);
console.log(JSON.stringify(totals));
