// Offline one-participant evaluation of the production optimizer, protocol in research/r24/FSRS_PROTOCOL.md.
// Usage: node scripts/r24/fsrs-history.mjs /path/to/verified-upstream.csv /outside/git/new-result.json
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { buildSync } from "esbuild";

const [, , source, target] = process.argv;
assert(source && target && !existsSync(target));
const sha = data => createHash("sha256").update(data).digest("hex");
const protocol = sha(readFileSync("research/r24/FSRS_PROTOCOL.md"));
assert.equal(protocol, "501cc9efcacbde5729e603b1124054a67170a50d3617a4ab1e0a4edc75b85dfa");
const raw = readFileSync(source);
const sourceHash = sha(raw);
assert.equal(sourceHash, "1cebb655825974579538877d018b5ffc8cc324bb6bb6fda9cbd5da85cfe9e445");
const bundle = buildSync({
  entryPoints: ["recall/scheduler/optimizer.ts"], write: false, bundle: true, platform: "node", format: "esm",
});
const { prepareHistory, fitPersonalization } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

// This parser accepts only the pinned unquoted fixture. No general CSV or external scheduling import.
const lines = raw.toString("utf8").trimEnd().split(/\r?\n/u);
assert.equal(lines.shift(), "card_id,review_rating,review_time,review_duration");
const rows = lines.map((line, i) => {
  const values = line.split(",");
  assert.equal(values.length, 4);
  const [card, grade, time, duration] = values;
  assert(/^\d+$/u.test(card) && /^[1-4]$/u.test(grade) && /(?:Z|\+00:00)$/u.test(time) && /^\d+$/u.test(duration));
  const at = Date.parse(time);
  assert(Number.isSafeInteger(at) && Number.isSafeInteger(Number(duration)));
  return { card, at, i, grade: Number(grade), duration: Number(duration) };
});
rows.sort((a, b) => a.at - b.at || a.i - b.i);
const prior = new Map();
const events = rows.map(({ card, at, grade, i }) => {
  const reviewCount = prior.get(card) ?? 0;
  prior.set(card, reviewCount + 1);
  return { id: String(i), card, at, rating: ["again", "hard", "good", "easy"][grade - 1], before: { reviewCount }, mode: "review" };
});
const split = prepareHistory(events);
assert.equal(split.counts.excluded, 0);
const { trainEnd, validationEnd } = split;
assert(rows[trainEnd - 1].at < rows[trainEnd].at && rows[validationEnd - 1].at < rows[validationEnd].at);
const observed = {
  participants: 1, cards: prior.size, rows: events.length, presentationsByPeriod: [trainEnd, validationEnd-trainEnd, rows.length-validationEnd],
  daysWithReviewsUTC: new Set(rows.map(r => Math.floor(r.at / 86400000))).size,
  durationMs: rows.reduce((sum, r) => sum + r.duration, 0),
  initial: split.rows.filter(r => r.days === -1).length, sameDay: split.rows.filter(r => r.days === 0).length,
};
assert.equal(observed.initial + observed.sameDay + split.counts.train + split.counts.validation + split.counts.test, rows.length);
const cpu = process.cpuUsage(), start = performance.now();
const answer = await fitPersonalization(events);
const wallMs = performance.now() - start, { user, system } = process.cpuUsage(cpu);
const { weights, ...result } = answer;
assert.equal(Boolean(weights), answer.status === "candidate");
if (weights) {
  assert(Object.isFrozen(weights));
  assert.equal(sha(JSON.stringify(weights)), answer.modelDigest);
}
const receipt = {
  protocol, runner: sha(readFileSync("scripts/r24/fsrs-history.mjs")), source: {
    repo: "open-spaced-repetition/py-fsrs", commit: "cb8b14e5157d14e7f8e448be2e5cbb933197ff6c", license: "MIT",
    csvSHA256: sourceHash, bytes: raw.length,
  },
  implementation: Object.fromEntries(["optimizer", "fsrs6", "policy", "validation", "types"].map(name =>
    [name, sha(readFileSync("recall/scheduler/" + name + ".ts"))])),
  observed, result,
  compute: { engine: process.version, platform: process.platform, architecture: process.arch,
    wallMs, userCpuMs: user / 1000, systemCpuMs: system / 1000, processMaxRssKiB: process.resourceUsage().maxRSS },
};
writeFileSync(target, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx", mode: 0o600 });
console.log("History verification completed", result.status, result.reason);
