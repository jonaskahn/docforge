"use strict";
/**
 * Session pack: shared on-disk state for parallel Docforge agents.
 *
 * Node peer of runtime/session/python/session_pack.py: same layout, same
 * files, same hashes (canonical JSON with sorted keys), same CLI and errors.
 * See the Python module docstring for the full contract.
 *
 * Layout under <repo>/.docforge/session/:
 *   context.json          frozen session context (orchestrator, once)
 *   cards/<doc-id>.json   execution card per document
 *   results/<doc-id>.json result contract per document
 *   evidence/<key>.json   evidence cache keyed by path + symbol + blob hash
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SCHEMA = "docforge-session/1";
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const CONTEXT_REQUIRED = ["graph", "tier", "audience", "layout"];
const CARD_REQUIRED = ["id", "path", "reader_question", "owned_topics", "evidence_query", "acceptance"];
const RESULT_REQUIRED = ["id", "status", "artifact", "summary"];
const RESULT_STATUS = new Set(["generated", "blocked", "failed"]);
const META = new Set(["schema", "context_hash", "frozen"]);

class PackError extends Error {}

// ---------------------------------------------------------------- canonical json (python parity)

const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (isPlain(v)) {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortKeys(v[k]);
    return out;
  }
  return v;
}
/** json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False) */
const canon = (obj) => JSON.stringify(sortKeys(obj));
/** json.dump(obj, indent=2, sort_keys=True, ensure_ascii=False) + "\n" */
const pretty = (obj) => JSON.stringify(sortKeys(obj), null, 2) + "\n";
const digest = (obj) => crypto.createHash("sha256").update(Buffer.from(canon(obj), "utf8")).digest("hex").slice(0, 16);

function pyRepr(v) {
  if (v === undefined || v === null) return "None";
  if (typeof v === "string") return v.includes("'") && !v.includes('"') ? `"${v}"` : `'${v.replace(/'/g, "\\'")}'`;
  return String(v);
}
const pyList = (arr) => `[${arr.map((s) => `'${s}'`).join(", ")}]`;

/** json.dumps(obj, ensure_ascii=False) single-line form: ", " and ": " separators. */
function pyDumps(v) {
  if (Array.isArray(v)) return `[${v.map(pyDumps).join(", ")}]`;
  if (v !== null && typeof v === "object") {
    return `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${pyDumps(x)}`).join(", ")}}`;
  }
  return JSON.stringify(v);
}

// ---------------------------------------------------------------- io helpers

const rootOf = (repo) => path.join(path.resolve(repo), ".docforge", "session");

function atomicWrite(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}.json`);
  try {
    fs.writeFileSync(tmp, pretty(obj), "utf8");
    fs.renameSync(tmp, file);
  } catch (exc) {
    try { fs.unlinkSync(tmp); } catch (_) { /* already gone */ }
    throw exc;
  }
}

function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (exc) {
    if (exc.code === "ENOENT") return null;
    throw exc;
  }
  try {
    return JSON.parse(text);
  } catch (exc) {
    throw new PackError(`${file}: invalid JSON (${exc.message})`);
  }
}

function jsonFiles(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json") && !f.startsWith(".")).sort()
    .map((f) => path.join(dir, f));
}
const stem = (file) => path.basename(file, ".json");

function checkId(docId) {
  if (typeof docId !== "string" || !ID_RE.test(docId)) {
    throw new PackError(`invalid id ${pyRepr(docId)}: use [A-Za-z0-9._-], max 128 chars`);
  }
  return docId;
}

function isEmpty(v) {
  return v === undefined || v === null || v === "" ||
    (Array.isArray(v) && v.length === 0) || (isPlain(v) && Object.keys(v).length === 0);
}
const missing = (obj, keys) => keys.filter((k) => isEmpty(obj[k]));
const strip = (obj, drop) => Object.fromEntries(Object.entries(obj).filter(([k]) => !drop.has(k)));

// ---------------------------------------------------------------- context

function init(repo, ctx, force = false) {
  if (!isPlain(ctx)) throw new PackError("context must be a JSON object");
  const miss = missing(ctx, CONTEXT_REQUIRED);
  if (miss.length) throw new PackError(`context missing required keys: ${pyList(miss)}`);
  const file = path.join(rootOf(repo), "context.json");
  if (fs.existsSync(file) && !force) throw new PackError("context.json already frozen; pass --force only after a re-plan");
  const body = strip(ctx, META);
  const pack = { schema: SCHEMA, frozen: true, context_hash: digest(body), ...body };
  atomicWrite(file, pack);
  return sortKeys(pack);
}

function context(repo) {
  const ctx = readJson(path.join(rootOf(repo), "context.json"));
  if (ctx === null) throw new PackError("no session context; the orchestrator runs `init` after the plan gate");
  if (ctx.context_hash !== digest(strip(ctx, META))) {
    throw new PackError("context.json was modified after freezing; re-run init --force from the plan");
  }
  return ctx;
}

// ---------------------------------------------------------------- cards / results

function cardPut(repo, card) {
  const ctx = context(repo);
  checkId(card.id === undefined ? "" : card.id);
  const miss = missing(card, CARD_REQUIRED);
  if (miss.length) throw new PackError(`card ${card.id === undefined ? "None" : card.id} missing required keys: ${pyList(miss)}`);
  const rel = card.path;
  if (typeof rel !== "string" || rel.startsWith("/") || rel.startsWith("\\") || /^[A-Za-z]:/.test(rel) ||
      rel.split(/[\\/]/).includes("..")) {
    throw new PackError(`card path ${pyRepr(rel)} must be repository-relative and stay inside the repository`);
  }
  const deps = card.depends_on === undefined ? [] : card.depends_on;
  if (!Array.isArray(deps) || deps.some((d) => typeof d !== "string")) {
    throw new PackError("depends_on must be a list of document ids");
  }
  const body = strip(card, new Set(["card_hash", "context_hash"]));
  const out = { ...body, context_hash: ctx.context_hash, card_hash: digest(body) };
  atomicWrite(path.join(rootOf(repo), "cards", `${card.id}.json`), out);
  return sortKeys(out);
}

function cardGet(repo, docId) {
  const card = readJson(path.join(rootOf(repo), "cards", `${checkId(docId)}.json`));
  if (card === null) throw new PackError(`no card for ${docId}`);
  return card;
}

function splitlines(s) {
  const parts = s.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
  if (parts.length && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function resultPut(repo, result) {
  const docId = checkId(result.id === undefined ? "" : result.id);
  const card = cardGet(repo, docId);
  const miss = missing(result, RESULT_REQUIRED);
  if (miss.length) throw new PackError(`result ${docId} missing required keys: ${pyList(miss)}`);
  if (!RESULT_STATUS.has(result.status)) throw new PackError(`status must be one of ${pyList([...RESULT_STATUS].sort())}`);
  if (result.artifact !== card.path) {
    throw new PackError(`artifact ${pyRepr(result.artifact)} is not this card's target ${pyRepr(card.path)}`);
  }
  if (splitlines(String(result.summary).trim()).length > 5) {
    throw new PackError("summary must be 5 lines or fewer; put detail in claims/gaps");
  }
  const out = { ...result, context_hash: card.context_hash, card_hash: card.card_hash };
  atomicWrite(path.join(rootOf(repo), "results", `${docId}.json`), out);
  return sortKeys(out);
}

const resultGet = (repo, docId) => readJson(path.join(rootOf(repo), "results", `${checkId(docId)}.json`));

function resume(repo, docId) {
  const ctx = context(repo);
  const card = cardGet(repo, docId);
  const res = resultGet(repo, docId);
  if (res === null) return { skip: false, reason: "no result yet" };
  if (res.status !== "generated") return { skip: false, reason: `previous status ${res.status === undefined ? "None" : res.status}` };
  if (res.context_hash !== ctx.context_hash) return { skip: false, reason: "session context changed since the result" };
  if (res.card_hash !== card.card_hash) return { skip: false, reason: "card changed since the result" };
  const artifact = path.join(path.resolve(repo), card.path);
  if (!(fs.existsSync(artifact) && fs.statSync(artifact).isFile())) return { skip: false, reason: "artifact file missing on disk" };
  return { skip: true, reason: "result is current", result: res };
}

// ---------------------------------------------------------------- evidence cache

function cacheKey(p, symbol, blob) {
  if (!p || !blob) throw new PackError("cache key needs --path and --blob (the git blob hash of the file)");
  return digest({ path: p.replace(/\\/g, "/"), symbol: symbol || "", blob });
}
const cacheGet = (repo, p, symbol, blob) => readJson(path.join(rootOf(repo), "evidence", `${cacheKey(p, symbol, blob)}.json`));
function cachePut(repo, p, symbol, blob, data) {
  const key = cacheKey(p, symbol, blob);
  atomicWrite(path.join(rootOf(repo), "evidence", `${key}.json`), { path: p, symbol: symbol || "", blob, data });
  return key;
}

// ---------------------------------------------------------------- scheduling

function waves(repo) {
  const cards = new Map(jsonFiles(path.join(rootOf(repo), "cards")).map((f) => [stem(f), readJson(f)]));
  const deps = new Map([...cards].map(([i, c]) => [i, c.depends_on || []]));
  const unknown = [...new Set([...deps.values()].flat().filter((d) => !cards.has(d)))].sort();
  if (unknown.length) throw new PackError(`depends_on references unknown cards: ${pyList(unknown)}`);
  const targets = new Map();
  for (const [i, c] of cards) {
    if (targets.has(c.path)) {
      throw new PackError(`cards ${targets.get(c.path)} and ${i} share target ${c.path}; one writer per file`);
    }
    targets.set(c.path, i);
  }
  const done = new Set();
  const out = [];
  while (done.size < cards.size) {
    const ready = [...cards.keys()].filter((i) => !done.has(i) && deps.get(i).every((d) => done.has(d))).sort();
    if (!ready.length) throw new PackError(`dependency cycle among ${pyList([...cards.keys()].filter((i) => !done.has(i)).sort())}`);
    out.push(ready);
    for (const r of ready) done.add(r);
  }
  return out;
}

function status(repo) {
  const root = rootOf(repo);
  const cards = jsonFiles(path.join(root, "cards")).map(stem);
  const state = { pending: [], current: [], stale: [], blocked: [] };
  for (const i of cards) {
    const r = resume(repo, i);
    if (r.skip) state.current.push(i);
    else if (r.reason === "no result yet") state.pending.push(i);
    else if (r.reason.startsWith("previous status")) state.blocked.push(i);
    else state.stale.push(i);
  }
  return { cards: cards.length, ...state, evidence_entries: jsonFiles(path.join(root, "evidence")).length };
}

// ---------------------------------------------------------------- cli

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--force") a.force = true;
    else if (t.startsWith("--")) a[t.slice(2)] = argv[++i];
    else a._.push(t);
  }
  return a;
}

function main(argv = process.argv.slice(2)) {
  const a = parseArgs(argv);
  const [cmd, action] = a._;
  const load = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const usage = "usage: session_pack.js {init,context,card,result,resume,cache,waves,status} --repo R ...\n";
  if (!cmd || !a.repo) {
    process.stderr.write(usage);
    return 2;
  }
  let out;
  try {
    if (cmd === "init") {
      if (!a.from) throw new PackError("init needs --from <context.json>");
      out = init(a.repo, load(a.from), !!a.force);
    } else if (cmd === "context") out = context(a.repo);
    else if (cmd === "card" || cmd === "result") {
      if (!a.id || !["put", "get"].includes(action)) throw new PackError(`${cmd} needs put|get and --id`);
      if (action === "put") {
        if (!a.from) throw new PackError("put needs --from <file.json>");
        const obj = load(a.from);
        if (obj.id !== a.id) throw new PackError(`--id ${a.id} does not match the file's id ${pyRepr(obj.id)}`);
        out = cmd === "card" ? cardPut(a.repo, obj) : resultPut(a.repo, obj);
      } else out = cmd === "card" ? cardGet(a.repo, a.id) : resultGet(a.repo, a.id);
    } else if (cmd === "resume") {
      if (!a.id) throw new PackError("resume needs --id");
      out = resume(a.repo, a.id);
    } else if (cmd === "cache") {
      if (!["key", "get", "put"].includes(action)) throw new PackError("cache needs key|get|put");
      if (action === "key") out = { key: cacheKey(a.path, a.symbol, a.blob) };
      else if (action === "get") {
        const hit = cacheGet(a.repo, a.path, a.symbol, a.blob);
        out = { hit: hit !== null, entry: hit };
      } else {
        if (!a.from) throw new PackError("cache put needs --from <data.json>");
        out = { key: cachePut(a.repo, a.path, a.symbol, a.blob, load(a.from)) };
      }
    } else if (cmd === "waves") {
      const w = waves(a.repo);
      out = { waves: w, max_parallel: Math.max(0, ...w.map((x) => x.length)) };
    } else if (cmd === "status") out = status(a.repo);
    else {
      process.stderr.write(usage);
      return 2;
    }
  } catch (exc) {
    if (!(exc instanceof PackError)) throw exc;
    process.stderr.write(pyDumps({ ok: false, error: exc.message }) + "\n");
    return 1;
  }
  process.stdout.write(JSON.stringify(sortKeys(out), null, 2) + "\n");
  return 0;
}

module.exports = {
  init, context, cardPut, cardGet, resultPut, resultGet, resume,
  cacheKey, cacheGet, cachePut, waves, status, digest, PackError, main,
};

if (require.main === module) process.exitCode = main();
