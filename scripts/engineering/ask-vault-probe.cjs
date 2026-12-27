"use strict";
// Local replay. Invoke with node .../ask-vault-probe.cjs [app directory].
// No user files, secrets, provider or external Obsidian instance.
let receive = () => {
  throw Error("Unexpected fetch");
};
globalThis.fetch = (...args) => receive(...args);
globalThis.window = globalThis;
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2] || path.join(__dirname, "../../app"));
const appRequire = require("node:module").createRequire(
  path.join(root, "package.json"),
);
const yaml = appRequire("js-yaml");
const { buildSync } = appRequire("esbuild");
const result = buildSync({
  stdin: {
    contents: [
      "semantic/obsidianSemanticController",
      "semantic/semanticRuntime",
      "chunking/markdownChunker",
      "indexing/obsidianDocumentSource",
      "utils/knowledgeScope",
      "rag/ragContextBuilder",
      "rag/research",
      "constants",
      "utils/protectedMarkdown",
    ]
      .map((p) => 'export * from "./' + p + '";')
      .join("\n"),
    resolveDir: root,
    loader: "ts",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  external: ["obsidian"],
  target: "node22",
});
class TFile {}
const obsidian = new Proxy(
  {
    __esModule: true,
    TFile,
    getLanguage: () => "ru",
    parseYaml: yaml.load,
    // Same delimiters as tests/protectedMarkdownFixture.ts. This is a mock of the host.
    getFrontMatterInfo(text) {
      const m =
        /^---[ \t]*\r?\n([\s\S]*?)^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/mu.exec(
          text,
        );
      return {
        exists: !!m && m.index === 0,
        frontmatter: m?.[1] || "",
        contentStart: m?.[0].length || 0,
      };
    },
  },
  { get: (o, k) => (k in o ? o[k] : class {}) },
);
const moduleStub = { exports: {} };
new Function("module", "exports", "require", result.outputFiles[0].text)(
  moduleStub,
  moduleStub.exports,
  (id) => (id === "obsidian" ? obsidian : appRequire(id)),
);
const m = moduleStub.exports;
const { ROUTERAI_BASE_URL: base, RESEARCH_MODEL: model } = m;
assert.equal(model, "subquadratic/subq-savant-1.5");
assert.equal(base, "https://routerai.ru/api/v1");
const question = "Где Falcon-47320?";
const normal =
  "---\nprivate: NOT_IN_BODY\nveynrel_prompt: 0\n---\nFalcon-47320 APPROVED_BODY";
const machine = process.argv[3] === "--json";
const observations = [];

// Only evidence observed at an invariant check can be a mutation witness.
// Exceptions from the transport, callbacks and ordinary assertions stay errors.
class Violation extends Error {
  constructor(outcome, message) {
    super(message);
    this.outcome = outcome;
  }
}

// A response can fail *after* fetch resolves. The dispatcher deliberately
// translates such errors into "price" or "uncertain", both valid negative
// scenarios. Observe the actual reads before that translation, without
// pre-reading the body or retrying. A 503 must never require decoding.
async function fixtureResponse(f, payload, options) {
  const expected = structuredClone(payload);
  const status = options?.status ?? 200;
  const response = await Response.json(payload, options);
  assert.equal(response.status, status);
  const read = { checked: false, decoded: false, needsBody: status === 200 };
  f.responses.push(read);
  return new Proxy(response, {
    get(target, prop) {
      try {
        const value = Reflect.get(target, prop, target);
        if (prop === "ok") {
          assert.equal(value, read.needsBody);
          read.checked = true;
        }
        if (prop === "json") {
          return async (...args) => {
            try {
              assert(read.checked && read.needsBody && !read.decoded);
              const body = await value.apply(target, args);
              assert.deepEqual(body, expected);
              read.decoded = true;
              return body;
            } catch (e) {
              f.errors.push(e);
              throw e;
            }
          };
        }
        return typeof value === "function" ? value.bind(target) : value;
      } catch (e) {
        f.errors.push(e);
        throw e;
      }
    },
  });
}

function fixture(content = normal) {
  const events = [],
    bodies = [],
    consents = [],
    reads = [],
    denied = new Set(["Deny.md"]),
    files = new Map(),
    listeners = {};
  const chunker = new m.MarkdownChunker();
  const metadata = [];
  let generation = 8;
  function add(name, text, indexed = true) {
    const file = Object.assign(new TFile(), {
      path: name,
      extension: "md",
      stat: { mtime: 10, size: Buffer.byteLength(text) },
      text,
    });
    files.set(name, file);
    if (indexed)
      for (const { text: ignored, ...row } of chunker.chunk({
        path: name,
        content: text,
      }))
        metadata.push({ ...row, preview: "PRIVATE_PREVIEW", score: 0.72 });
    return file;
  }
  const doc = add("A.md", content);
  add("NotIndexed.md", "Falcon-47320 NEVER_INDEXED", false);
  add("Deny.md", "Falcon-47320 DENIED_SECRET");
  const vault = {
    getFileByPath: (p) => files.get(p),
    cachedRead: async (f) => {
      reads.push(f.path);
      return f.text;
    },
    on: (event, fn) => {
      listeners[event] = fn;
    },
    getMarkdownFiles: () => [...files.values()],
  };
  const app = {
    vault,
    workspace: { onLayoutReady: () => {} },
    metadataCache: { getFileCache: () => null, resolvedLinks: {} },
  };
  m.setInstructionScope(vault, (p) => denied.has(p));
  const source = new m.ObsidianMarkdownDocumentSource(app);
  const searchService = {
    search: async (q, o) => {
      events.push("search" + o.limit);
      return metadata.map((row) => ({
        path: row.path,
        score: row.score,
        matches: [row],
      }));
    },
  };
  const vectorStore = {
    getStats: () => ({ generation, dimensions: 3 }),
    listMetadata: () => metadata,
  };
  const indexingService = {
    getStats: () => ({
      initialized: true,
      vectorCount: metadata.length,
      vectorGeneration: generation,
      dimensions: 3,
    }),
  };
  const runtime = new m.LazySemanticRuntime(async () => ({
    vectorStore,
    chunker,
    searchService,
    indexingService,
    source,
    discoveryService: {},
    ragContextBuilder: new m.RagContextBuilder(searchService, source, chunker),
  }));
  const settings = {
    provider: "routerai",
    model: "ordinary-fixture",
    baseUrl: base,
    apiKey: "LOCAL_PLACEHOLDER",
    temperature: 0.1,
    semantic: {
      enabled: true,
      embeddingProvider: "ollama",
      embeddingModel: "local",
      embeddingBaseUrl: "http://localhost:11434",
    },
    semanticAutoSyncSuspended: true,
  };
  const host = {
    app,
    settings,
    registerEvent: () => {},
    manifest: { id: "probe" },
  };
  const ac = new AbortController();
  const f = {
    add,
    doc,
    reads,
    events,
    denied,
    bodies,
    consents,
    settings,
    metadata,
    ac,
    accept: true,
    modify: () => listeners.modify(doc),
    advance: () => generation++,
    afterConfirm: () => {},
    quote: () => {},
    status: 200,
    provider: "Subquadratic",
    postHook: () => {},
    errors: [],
    responses: [],
    decisions: [],
    prices: [],
    fallbacks: 0,
  };
  const controller = new m.ObsidianSemanticController(host, {
    confirm: async (_app, copy) => {
      events.push("confirm");
      consents.push(copy);
      await f.afterConfirm();
      f.decisions.push(f.accept);
      return f.accept;
    },
    streamLanguageModel: async (_s, _system, user, onToken) => {
      events.push("standard");
      bodies.push(user);
      onToken("OK [S1]");
    },
  });
  controller.runtimeSlot = {
    snapshot: settings.semantic,
    runtime,
    epoch: controller.settingsEpoch,
    signature: m.settingsSignature(settings.semantic),
  };
  controller.runtimeForSnapshot = async () => runtime; // Simulates a loaded local index.
  controller.registerAutomaticSync();
  f.ask = (options = { mode: "research" }) =>
    controller.askVault(question, options, ac.signal);
  f.clear = () => runtime.adaptive?.clear();
  let quotes = 0;
  receive = async (req) => {
    events.push(req.method);
    try {
      assert.equal(req.credentials, "omit");
      assert.equal(req.redirect, "error");
      assert.equal(req.referrerPolicy, "no-referrer");
      if (req.method === "GET") {
        assert.equal(req.url, base + "/models/" + model + "/endpoints");
        assert.equal(req.body, null);
        assert.equal(req.headers.has("authorization"), false);
        const e = {
          tag: "subquadratic",
          provider_name: "Subquadratic",
          status: 0,
          pricing: { prompt: "0.001", completion: "0.002" },
          pricing_units: { prompt: "token", completion: "token" },
          variable_pricings: [],
          supported_parameters: ["reasoning_effort", "max_tokens"],
          context_length: 4194304,
          max_completion_tokens: 16384,
        };
        await f.quote(e, ++quotes);
        f.prices.push(e.pricing.prompt);
        return await fixtureResponse(f, { data: { id: model, endpoints: [e] } });
      }
      assert.equal(req.method, "POST");
      assert.equal(req.url, base + "/chat/completions");
      const body = await req.json();
      bodies.push(body.messages[1].content);
      assert.equal(body.model, model);
      // Check the whole provider object. Defer reporting a fallback violation
      // until the scenario completes, so a failed mock response takes priority.
      const fallback = body.provider?.allow_fallbacks === true;
      assert.deepEqual(body.provider, { only: ["subquadratic"], allow_fallbacks: fallback });
      if (fallback) f.fallbacks++;
      assert.equal(body.stream, false);
      assert.equal(body.max_tokens, 16384);
      assert.equal(body.reasoning_effort, "low");
      await f.postHook();
      return await fixtureResponse(
        f,
        {
          id: "local",
          provider: f.provider,
          model,
          choices: [
            {
              finish_reason: "stop",
              message: { role: "assistant", content: "OK [S1]" },
            },
          ],
        },
        { status: f.status },
      );
    } catch (e) {
      f.errors.push(e);
      throw e;
    }
  };
  return f;
}
let failures = 0,
  passed = 0;
async function test(testName, fn, content) {
  const f = fixture(content);
  const row = { id: testName, events: f.events, outcome: "pass" };
  const completed = () => f.responses.every((r) => r.checked && r.needsBody === r.decoded);
  try {
    await fn(f);
    assert.deepEqual(f.errors, []);
    assert(completed(), "Unverified mock response");
    if (f.fallbacks) {
      assert.equal(f.fallbacks, f.bodies.length);
      throw new Violation("fallback-enabled", "Unexpected provider fallback");
    }
    if (!machine) console.log("PASS", testName, "|", f.events.join(" "));
    passed++;
  } catch (e) {
    ++failures;
    const error = f.errors[0] ?? e;
    const exact = !f.errors.length && completed() && e instanceof Violation &&
      (!f.fallbacks || e.outcome === "fallback-enabled");
    row.outcome = exact ? e.outcome : "error";
    if (!exact) row.error = error?.code === "EIO" ? "EIO" : "unexpected";
    if (!machine) console.log("FAIL", testName, "|", f.events.join(" "), "|", error?.message);
  } finally {
    f.clear();
  }
  observations.push(row);
}
const blocked = async (f, reason) => {
  let err;
  let completed = false;
  try {
    await f.ask();
    completed = true;
  } catch (e) {
    err = e;
  }
  if (completed && f.bodies.length === 1 && f.decisions.length === 1) {
    if (reason === "AbortError" && f.decisions[0] === false)
      throw new Violation("post-after-refusal", "Unexpected model request");
    if (reason === "price" && f.decisions[0] === true && f.prices.length === 2 &&
        f.prices[0] !== f.prices[1])
      throw new Violation("post-after-price-change", "Unexpected model request");
  }
  assert.equal(f.bodies.length, 0, "Unexpected model request");
  assert.equal(err?.reason ?? err?.name, reason);
};
async function run() {
  await test("default smart", async (f) => {
    const r = await f.ask({});
    assert.equal(r.context.trace.route, "lookup");
    assert.deepEqual(f.events, ["search32", "standard"]);
  });
  await test("explicit fast R26", async (f) => {
    const r = await f.ask({ mode: "fast" });
    assert.equal(r.context.trace, undefined);
    assert.deepEqual(f.events, ["search12", "standard"]);
  });
  await test("research twice, scope, URL, provider and fresh consent", async (f) => {
    f.add(".hidden/Hidden.md", "HIDDEN_PRIVATE");
    f.add("../Bad.md", "UNSAFE_PATH");
    f.add("B.md", "# Header\nSecond allowed");
    await f.ask();
    await f.ask();
    assert.deepEqual(f.events, [
      "GET",
      "confirm",
      "GET",
      "POST",
      "GET",
      "confirm",
      "GET",
      "POST",
    ]);
    assert.deepEqual(f.reads, ["A.md", "B.md", "A.md", "B.md"]);
    assert.equal(f.consents.length, 2);
    for (const c of f.consents)
      assert.match(c.paragraphs.join(" "), /\d+\.\d{2} ₽/);
    for (const body of f.bodies) {
      assert.match(body, /APPROVED_BODY/);
      assert.match(body, /Second allowed/);
      assert.doesNotMatch(
        body,
        /HIDDEN_PRIVATE|UNSAFE_PATH|NEVER_INDEXED|DENIED_SECRET|PRIVATE_PREVIEW|NOT_IN_BODY/,
      );
    }
  });
  await test("decline", async (f) => {
    f.accept = false;
    await blocked(f, "AbortError");
    assert.deepEqual(f.events, ["GET", "confirm"]);
  });
  await test("wrong profile", async (f) => {
    f.settings.provider = "openrouter";
    await blocked(f, "settings");
    assert.deepEqual(f.events, []);
  });
  await test("missing tariff", async (f) => {
    f.quote = (e) => delete e.pricing.prompt;
    await blocked(f, "price");
    assert.deepEqual(f.events, ["GET"]);
  });
  await test("changed quote", async (f) => {
    f.quote = (e, i) => {
      if (i === 2) e.pricing.prompt = "0.002";
    };
    await blocked(f, "price");
  });
  await test("new index generation after consent", async (f) => {
    f.afterConfirm = f.advance;
    await blocked(f, "changed");
  });
  await test("path excluded during re-quote", async (f) => {
    f.quote = (e, i) => {
      if (i === 2) f.denied.add("A.md");
    };
    await blocked(f, "changed");
  });
  await test("modified mtime after confirmation", async (f) => {
    f.afterConfirm = () => {
      f.doc.stat.mtime++;
    };
    await blocked(f, "changed");
  });
  await test("stale content at initial read", async (f) => {
    f.doc.text = f.doc.text.replace("APPROVED", "MODIFIED");
    await blocked(f, "changed");
  });
  await test("protected at initial read", async (f) => {
    f.doc.text = f.doc.text.replace("prompt: 0", "prompt: 1");
    await blocked(f, "changed");
  });
  await test("abort at consent", async (f) => {
    f.afterConfirm = () => f.ac.abort();
    await blocked(f, "AbortError");
  });
  for (const [label, mutate] of [
    [
      "HTTP 503",
      (f) => {
        f.status = 503;
      },
    ],
    [
      "different provider",
      (f) => {
        f.provider = "Other";
      },
    ],
  ]) {
    await test(label + " without retry", async (f) => {
      mutate(f);
      await assert.rejects(f.ask(), { reason: "uncertain" });
      assert.deepEqual(f.events, ["GET", "confirm", "GET", "POST"]);
    });
  }
  await test("parallel research in one controller", async (f) => {
    f.afterConfirm = async () => assert.rejects(f.ask(), { reason: "busy" });
    await f.ask();
    assert.deepEqual(f.events, ["GET", "confirm", "GET", "POST"]);
  });
  await test("connection changes while prompting", async (f) => {
    f.afterConfirm = () => {
      f.settings.baseUrl = "https://invalid.invalid";
    };
    await blocked(f, "changed");
  });
  await test("late cancellation after dispatch, no retry", async (f) => {
    f.postHook = () => f.ac.abort();
    await assert.rejects(f.ask(), { reason: "uncertain" });
    assert.deepEqual(f.events, ["GET", "confirm", "GET", "POST"]);
  });
  await test("no injection via local onContext callback", async (f) => {
    try {
      await f.ask({
        mode: "research",
        onContext: (c) => {
          c.sources.push({
            ...c.sources[0],
            id: "S9",
            path: "NotIndexed.md",
            text: "NOT_INDEXED_SYNTHETIC",
          });
        },
      });
    } catch (e) {
      if (!(e instanceof TypeError) && e.reason !== "changed") throw e;
    }
    assert(
      !f.bodies.some((b) => b.includes("NOT_INDEXED_SYNTHETIC")),
      "Mutable source list accepted callback-provided value",
    );
  });
  await test("smart cache after modify event marks source protected", async (f) => {
    const opts = { mode: "smart", deeper: true };
    await f.ask(opts);
    assert.equal(f.bodies.length, 1);
    f.doc.text = f.doc.text.replace("prompt: 0", "prompt: 1");
    assert(m.protectedMarkdownContent(f.doc.text));
    assert.equal(Buffer.byteLength(f.doc.text), f.doc.stat.size);
    f.modify();
    try {
      await f.ask(opts);
    } catch (e) {
      if (e.name !== "RagInsufficientContextError" && e.reason !== "changed")
        throw e;
    }
    assert.equal(
      f.bodies.length,
      1,
      "Cached content reached standard generation twice, reads " + f.reads,
    );
  });
  await test("same mtime and size, modify event marks source protected", async (f) => {
    f.afterConfirm = () => {
      f.doc.text = f.doc.text.replace("prompt: 0", "prompt: 1");
      assert(m.protectedMarkdownContent(f.doc.text));
      assert.equal(Buffer.byteLength(f.doc.text), f.doc.stat.size);
      f.modify();
    };
    await blocked(f, "changed");
  });
  for (const [label, content] of [
    ["opening delimiter with spaces", normal.replace("---", "---  ")],
    ["closing delimiter with spaces", normal.replace("\n---\n", "\n---  \n")],
    ["YAML document end", normal.replace("\n---\n", "\n...\n")],
  ]) {
    await test(
      "no YAML fields: " + label,
      async (f) => {
        try {
          await f.ask();
        } catch (e) {
          if (
            !["changed"].includes(e.reason) &&
            e.name !== "RagInsufficientContextError"
          )
            throw e;
        }
        if (f.bodies.some((b) => b.includes("NOT_IN_BODY")))
          throw new Violation("frontmatter-in-post", "Frontmatter value reached POST");
      },
      content,
    );
  }
  if (machine) console.log(JSON.stringify({ schema: "ask-vault/1", cases: observations }));
  else console.log("Summary", passed, "passed,", failures, "failed");
  process.exitCode = failures ? 1 : 0;
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 2;
});
