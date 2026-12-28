#!/usr/bin/env node
// Runs the whole page suite as a series of vitest commands, each capped under 150 s (one slow test may take longer), and resumes.
//   node scripts/test-pages.mjs [--build] [--fresh] [--only <text>] [--cap <seconds>] [--one-cap <seconds>] [--group <seconds>] [--jobs <k>]
//                               [--state <path>] [--steps <n>]
// --build runs `pnpm build` once at the start (never between steps). --fresh forgets saved results (not durations).
// --steps n starts at most n vitest commands, then stops and exits 3 ("run again to resume"), so one call with
// --steps 1 stays under a 150 s shell limit (a single test that is slower does not: give --cap 145 to have it killed). In that mode a step that already has a solo result (failed or skipped)
// is not run again; only a passed or recorded result is read back, so repeated calls walk the whole suite once.
// --jobs k runs up to k vitest commands at once, the longest first (default 1), and never more than test/pages/limits.ts gives. A step that fails or times out
// while others ran beside it is run again alone at the end, and only that solo result counts: a page test is judged
// on an idle machine, as with --jobs 1.
// A file runs as one command. A file that hits the cap, or whose recorded time is over the group budget, is split:
// its tests are packed in file order into commands of at most --group seconds of recorded time (default 100), and a
// test with no recorded time runs alone. A group that hits the cap is split into one command per test.
// Each result is saved in node_modules/.cache/paint-kit/pages-runner.json, so a re-run skips what passed. A test that
// passed over its time limit (test/pages/limits.ts), where the limits are judged, is not kept: the next run times it again.
// Each test's time is saved in pages-runner.durations.json beside it. Durations outlive a stamp change and --fresh:
// they only plan the commands (split, pack, order), and never decide a result. Delete the file to forget them.
// A command that hits the cap is killed with its process group plus its whole descendant tree (Chromium leads its own group).
// Saved results carry a stamp (the seeds of the run, HEAD, diff of test/src/bars/scripts and the config files, untracked files, dist build time); a changed stamp discards them.
import { spawn, execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { statSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from "node:fs";
import { loadavg } from "node:os";
import path from "node:path";
import { HANG_S, LIMITS } from "../test/pages/limits.ts";
import { EVERY_SEED } from "../test/pages/seeds.ts";
import { report, saveTimes } from "../test/pages/time-report.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const STATE = path.resolve(opt("--state") ?? path.join(ROOT, "node_modules/.cache/paint-kit/pages-runner.json"));
// scratch JSON files live beside the state file, so two runners with different --state never share them
const scratch = (n) => path.join(path.dirname(STATE), `${path.basename(STATE, ".json")}.${n}.json`);
const DURATIONS = scratch("durations");
const CAP_MS = Number(opt("--cap") ?? 145) * 1000;
// A command of one test cannot be split, so it gets the time vitest gives a test, and 25 s to start and stop. With --cap it is held to that, unless --one-cap gives it its own.
const ONE_TEST_CAP_MS = opt("--one-cap") !== undefined ? Number(opt("--one-cap")) * 1000 : opt("--cap") === undefined ? (HANG_S + 25) * 1000 : CAP_MS;
const GROUP_S = Number(opt("--group") ?? 100);
const ASKED = Number(opt("--jobs") ?? 1);
// Each command drives a browser, as a worker of a whole run does: no more of them than that run would have.
const JOBS = Math.min(ASKED, LIMITS.workers);
const STEPS = opt("--steps") === undefined ? Infinity : Number(opt("--steps"));
if (!(STEPS >= 1) || (STEPS !== Infinity && !Number.isInteger(STEPS))) { console.error("--steps takes a whole number of at least 1"); process.exit(2); }
if (!(ASKED >= 1) || !Number.isInteger(ASKED)) { console.error("--jobs takes a whole number of at least 1"); process.exit(2); }
if (!(GROUP_S > 0)) { console.error("--group takes a number of seconds above 0"); process.exit(2); }
// Fixed cost of one command (vitest start, page server, browser launch) added to a group's recorded test time:
// 10 s, or a tenth of the group budget when that is smaller (the runner's own test packs 1 s tests).
const OVERHEAD_S = Math.min(10, GROUP_S / 10);
if (JOBS < ASKED) console.log(`--jobs ${ASKED}: ${JOBS} at once, the most this machine or its job queue gives (test/pages/limits.ts)`);
console.log(`time: a command is stopped after ${CAP_MS / 1000} s, a command of one test after ${ONE_TEST_CAP_MS / 1000} s`);
let steps = 0;
const canSpend = () => steps < STEPS;
const only = opt("--only");
const VITEST = ["vitest", "run", "-c", "vitest.pages.config.ts"];

if (args.includes("--build")) {
  const b = spawnSync("pnpm", ["build"], { cwd: ROOT, stdio: "inherit" });
  if (b.status !== 0) process.exit(b.status ?? 1);
}
mkdirSync(path.dirname(STATE), { recursive: true });
// A failed git call throws: an empty stamp would let stale results look current.
const sh = (cmd, a) => execFileSync(cmd, a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
const untracked = sh("git", ["ls-files", "--others", "--exclude-standard", "--", "test", "bars", "swatches", "src"]).split("\n").filter(Boolean).sort();
const untrackedHash = createHash("sha1");
for (const f of untracked) untrackedHash.update(f).update(readFileSync(path.join(ROOT, f)));
const stamp = {
  seeds: EVERY_SEED ? "all" : "first",
  head: sh("git", ["rev-parse", "HEAD"]).trim(),
  diff: createHash("sha1").update(sh("git", ["diff", "HEAD", "--", "test", "src", "bars", "swatches", "scripts", "vitest.pages.config.ts", "package.json", "pnpm-lock.yaml"])).digest("hex"),
  untracked: untrackedHash.digest("hex"),
  dist: (() => { try { return statSync(path.join(ROOT, "dist/src/engine/index.js")).mtimeMs; } catch { return 0; } })(),
};

// Durations: { files: { [file]: { whole?: { secs, status }, tests: { [name]: secs } } } }. Planning data only.
let durations = { files: {} };
try { durations = JSON.parse(readFileSync(DURATIONS, "utf8")); } catch {}
const dfile = (file) => (durations.files[file] ??= { tests: {} });
const saveDurations = () => writeFileSync(DURATIONS, JSON.stringify(durations, null, 1));
/** Folds a result record into the durations: a whole-file step, or one test of a split file. */
function learn(key, rec) {
  const [file, name] = key.split(" :: ");
  if (name === undefined) {
    if (isMarker(rec)) { dfile(file).whole = { secs: rec.secs, status: "timeout" }; return; } // the file had to be split
    dfile(file).whole = { secs: rec.secs, status: rec.status };
    for (const t of rec.tests ?? []) if (t.title && t.status === "passed") dfile(file).tests[t.title] = +(t.ms / 1000).toFixed(1);
  } else if (rec.status === "passed" || rec.status === "failed") dfile(file).tests[name] = rec.secs;
}

/** A split file's own record (its list of names), not a run. The old runner's marker has only `names`. */
const isMarker = (u) => u.split === true || u.names !== undefined;
/** A result that ran while another command ran beside it and did not pass: only a solo re-run judges it. */
const pendingSolo = (u) => (u.status === "failed" || u.status === "timeout") && u.solo === false;

let state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { units: {} };
if (!state.stamp || JSON.stringify(state.stamp) !== JSON.stringify(stamp) || args.includes("--fresh")) {
  // Harvest the old results' times before they go: the next run plans its commands from them.
  for (const [k, u] of Object.entries(state.units ?? {})) learn(k, u);
  saveDurations();
  if (existsSync(STATE)) console.log(args.includes("--fresh") ? "saved results discarded: --fresh" : "saved results discarded: no stamp, or the seeds, HEAD, tracked diff, untracked test/bars/src files or dist build changed since they were saved");
  state = { units: {} };
}
state.stamp = stamp;
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 1));

const files = [
  ...readdirSync(path.join(ROOT, "test/pages"), { recursive: true }).filter((f) => f.endsWith(".test.ts")).sort().map((f) => `test/pages/${f}`),
  ...readdirSync(path.join(ROOT, "bars")).map((d) => `bars/${d}/gate.test.ts`).filter((f) => existsSync(path.join(ROOT, f))).sort(),
].filter((f) => !only || f.includes(only));

function descendants(root) {
  try {
    const rows = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
    const out = [];
    const queue = [root];
    while (queue.length) { const p = queue.pop(); for (const [pid, ppid] of rows) if (ppid === p) { out.push(pid); queue.push(pid); } }
    return out;
  } catch { return []; }
}

/** The name vitest -t matches: describe and test titles joined with " > " (the JSON fullName uses a space). */
const titleOf = (a) => [...(a.ancestorTitles ?? []), a.title].join(" > ");

/** Runs one vitest command under a cap. Resolves { code, ms, timedOut, tests }; each test carries its -t title. */
function run(extra, outFile, capMs = CAP_MS) {
  return new Promise((resolve) => {
    rmSync(outFile, { force: true });
    const t0 = Date.now();
    const child = spawn("npx", [...VITEST, ...extra, "--reporter=json", `--outputFile=${outFile}`], { cwd: ROOT, detached: true, stdio: ["ignore", "ignore", "ignore"] });
    let timedOut = false;
    // Playwright starts Chromium as its own process-group leader, so the group kill alone misses it.
    // Collect the descendant tree (by parent pid) and kill every member as well as the group.
    const killGroup = () => {
      const kids = descendants(child.pid);
      try { process.kill(-child.pid, "SIGKILL"); } catch {}
      for (const pid of kids) { try { process.kill(pid, "SIGKILL"); } catch {} }
    };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, capMs);
    child.on("exit", (code) => {
      clearTimeout(timer);
      killGroup(); // leave no worker or browser behind (a Chromium left over reparents; sweep the group and known kids)
      let tests = [];
      try {
        const j = JSON.parse(readFileSync(outFile, "utf8"));
        tests = j.testResults.flatMap((f) => f.assertionResults.map((a) => ({ name: a.fullName, title: titleOf(a), status: a.status, ms: Math.round(a.duration ?? 0) })));
      } catch {}
      resolve({ code: timedOut ? null : code, ms: Date.now() - t0, timedOut, tests });
    });
  });
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\\/-]/g, "\\$&");
/** An anchored pattern that matches exactly these expanded test names. */
const pattern = (names) => (names.length === 1 ? `^${escapeRe(names[0])}$` : `^(?:${names.map(escapeRe).join("|")})$`);

// ---- the pool --------------------------------------------------------------------------------------------------
// A job is { est, label, go(slot, tok) }. Workers take the longest estimate first; a job may add jobs when it ends.
// tok.solo stays true only while no other command runs beside this one, from its start to its end.
let running = 0;
let spent = false;
let queue = [];
let waiters = [];
const live = new Set();
const wakeAll = () => { const w = waiters; waiters = []; for (const r of w) r(); };
const add = (job) => { queue.push(job); wakeAll(); };
async function drain(k) {
  await Promise.all(Array.from({ length: k }, async (_, slot) => {
    for (;;) {
      if (!queue.length) {
        if (!running) { wakeAll(); return; }
        await new Promise((r) => waiters.push(r));
        continue;
      }
      if (!canSpend()) { spent = true; queue = []; wakeAll(); return; }
      queue.sort((a, b) => b.est - a.est);
      const job = queue.shift();
      const tok = { solo: live.size === 0 };
      for (const other of live) other.solo = false;
      live.add(tok);
      steps++;
      running++;
      try { await job.go(slot, tok); } finally { live.delete(tok); running--; wakeAll(); }
    }
  }));
}

const loadNow = () => loadavg()[0].toFixed(1);

/** Expanded row names (each.* templates filled in): a collect-only run whose skipped rows carry their titles. */
async function listTests(file, slot) {
  const r = await run([file, "-t", "^$"], scratch(`list-${slot}`), 120_000);
  if (r.timedOut || !r.tests.length) return null;
  return [...new Set(r.tests.map((t) => t.title))];
}

/** Records one leaf result and prints its line. */
function record(key, rec) {
  state.units[key] = rec;
  learn(key, rec);
  save();
  saveDurations();
  console.log(`${rec.status.padEnd(8)} ${String(rec.secs).padStart(6)} s  load ${rec.load}${rec.solo ? "" : " (beside others)"}  ${key}`);
}

/** A whole-file step. "skipped" is allowed: a skipIf file passes nothing and skips its rows. */
async function wholeFile(file, slot, tok) {
  const load = loadNow();
  const r = await run([file], scratch(`out-${slot}`));
  const nPassed = r.tests.filter((t) => t.status === "passed").length;
  const nFailed = r.tests.filter((t) => t.status === "failed").length;
  const nSkipped = r.tests.filter((t) => t.status === "skipped" || t.status === "pending" || t.status === "todo").length;
  // passed only when the JSON shows at least one test passed and none failed (zero tests collected is not a pass)
  const status = r.timedOut ? "timeout" : r.code !== 0 || nFailed > 0 ? "failed" : nPassed > 0 ? "passed" : nSkipped > 0 ? "skipped" : "failed";
  const rec = { status, secs: +(r.ms / 1000).toFixed(1), load, solo: tok.solo, tests: r.tests };
  record(file, rec);
  if (status === "failed" && nFailed === 0 && r.code === 0) console.log("           no test ran (no tests collected, or no JSON result)");
  for (const t of r.tests.filter((t) => t.status === "failed")) console.log(`           FAILED: ${t.name}`);
  if (status === "timeout") splitFile(file);
}

/**
 * A group step: these tests of one file in one command. Each named test must pass by name; a named test that did
 * not run (no match, or skipped) is a failure, so a pattern can never quietly run fewer tests than it names.
 */
async function group(file, names, slot, tok) {
  const load = loadNow();
  const r = await run([file, "-t", pattern(names)], scratch(`out-${slot}`), names.length === 1 ? ONE_TEST_CAP_MS : CAP_MS);
  const solo = tok.solo;
  if (r.timedOut && names.length > 1) {
    console.log(`timeout  ${(r.ms / 1000).toFixed(1).padStart(6)} s  load ${load}  ${file} :: group of ${names.length}, split into one command per test`);
    for (const n of names) addGroup(file, [n]);
    return;
  }
  const by = new Map(r.tests.map((t) => [t.title, t]));
  const extra = r.tests.filter((t) => t.status === "passed" && !names.includes(t.title));
  if (extra.length) console.log(`           pattern also ran ${extra.length} unnamed rows (${extra[0].title}); counted as failures of the group`);
  for (const n of names) {
    const t = by.get(n);
    const status = r.timedOut ? "timeout"
      : t?.status === "passed" && !extra.length && (r.code === 0 || r.tests.some((x) => x.status === "failed")) ? "passed"
      : "failed";
    // A test's own time when the JSON has it; a single-test command that died has only the command's time.
    const secs = t && !r.timedOut ? +(t.ms / 1000).toFixed(1) : +(r.ms / 1000).toFixed(1);
    record(`${file} :: ${n}`, { status, secs, load, solo, group: names.length });
    if (status === "failed") console.log(t ? (t.status === "failed" ? `           FAILED: ${t.name}` : `           did not run (${t.status})`) : "           no test ran (the name matched no row, or no JSON result)");
  }
}

/** A named test's planning estimate in seconds: its recorded time, or unknown. */
const known = (file, name) => durations.files[file]?.tests?.[name];
function addGroup(file, names) {
  const est = OVERHEAD_S + names.reduce((s, n) => s + (known(file, n) ?? CAP_MS / 1000), 0);
  add({ est, label: `${file} :: ${names.length}`, go: (slot, tok) => group(file, names, slot, tok) });
}

/** Packs the tests that still need a result into groups by recorded time; unknown tests go alone. */
function packAndAdd(file, names) {
  const todo = names.filter((n) => { const u = state.units[`${file} :: ${n}`]; return !u || (!stands(u) && !pendingSolo(u)); });
  let cur = [];
  let sum = OVERHEAD_S;
  const flush = () => { if (cur.length) addGroup(file, cur); cur = []; sum = OVERHEAD_S; };
  for (const n of todo) {
    const s = known(file, n);
    if (s === undefined) { flush(); addGroup(file, [n]); continue; }
    if (cur.length && sum + s > GROUP_S) flush();
    cur.push(n);
    sum += s;
  }
  flush();
}

/** Marks a file as split and queues its list step (or its groups, when the names are known for this stamp). */
function splitFile(file) {
  const names = state.units[file]?.names;
  const prev = state.units[file];
  state.units[file] = { status: "timeout", secs: prev?.secs ?? 0, load: prev?.load ?? loadNow(), tests: [], split: true, names: names ?? null };
  save();
  if (names) return packAndAdd(file, names);
  const est = Object.values(durations.files[file]?.tests ?? {}).reduce((s, x) => s + x, 0) || CAP_MS / 1000;
  add({ est, label: `${file} (list)`, go: async (slot) => {
    const listed = await listTests(file, slot);
    if (!listed) { console.log(`failed   ${file}: the list run wrote no JSON, so the file cannot be split`); state.units[file].listFailed = true; save(); return; }
    state.units[file].names = listed;
    save();
    packAndAdd(file, listed);
  } });
}

/** Whether a recorded result stands: passed always; failed, timeout or skipped only when it ran alone and in --steps mode. */
const stands = (u) => u.status === "passed" || (STEPS !== Infinity && u.solo !== false && (u.status === "failed" || u.status === "skipped"));

/** Plans every file in scope: skip what stands, split what is known to be long, else run whole. */
function plan() {
  for (const file of files) {
    const u = state.units[file];
    if (u && !isMarker(u)) {
      if (stands(u)) { if (u.status === "passed") console.log(`skip     ${file} (passed before)`); continue; }
      if (pendingSolo(u)) continue; // the solo pass runs it
      if (u.status === "timeout") { splitFile(file); continue; }
    }
    if (u?.listFailed && STEPS !== Infinity) continue; // in --steps mode a failed list stands, as a failed step does
    if (u && isMarker(u)) { if (u.names) packAndAdd(file, u.names); else splitFile(file); continue; }
    const d = durations.files[file]?.whole;
    if (d && (d.status === "timeout" || d.secs > GROUP_S)) { splitFile(file); continue; }
    add({ est: d?.secs ?? CAP_MS / 1000, label: file, go: (slot, tok) => wholeFile(file, slot, tok) });
  }
}

plan();
await drain(JOBS);
// Solo pass: a step that failed or timed out while other commands ran beside it runs again alone.
if (!spent) {
  const redo = Object.entries(state.units).filter(([k, u]) => pendingSolo(u) && files.some((f) => k === f || k.startsWith(`${f} :: `)));
  if (redo.length) console.log(`\nsolo pass: ${redo.length} step${redo.length > 1 ? "s" : ""} that did not pass beside others run again alone`);
  for (const [k] of redo) {
    const [file, name] = k.split(" :: ");
    if (name === undefined) add({ est: 0, label: file, go: (slot, tok) => wholeFile(file, slot, tok) });
    else addGroup(file, [name]);
  }
  await drain(1);
}

// Summary over the leaf steps: a file that ran whole, or each test of a file that had to be split.
const leaves = Object.entries(state.units).filter(([k, u]) => k.includes(" :: ") || !isMarker(u));
const inScope = leaves.filter(([k]) => files.some((f) => k === f || k.startsWith(`${f} :: `)));
const count = (s) => inScope.filter(([, u]) => u.status === s).length;
const listFailed = files.filter((f) => state.units[f]?.listFailed).length;
// A split file's test with no record yet (a --steps stop) is not counted; a file whose list run failed is a failure.
const bad = count("failed") + count("timeout") + listFailed;
const waiting = inScope.filter(([, u]) => pendingSolo(u)).length;
if (waiting) console.log(`\n${waiting} step${waiting > 1 ? "s" : ""} failed beside others and wait for the solo pass; they count as failed until it runs`);
// Each test's own time, from the file that ran whole or from its own step: judged by the limits the whole vitest run has.
const times = inScope.flatMap(([k, u]) => {
  const [file, name] = k.split(" :: ");
  if (name !== undefined) return [{ file, name, seconds: u.secs }];
  return (u.tests ?? []).filter((t) => t.status === "passed" || t.status === "failed").map((t) => ({ file, name: t.title, seconds: t.ms / 1000 }));
});
const slow = report(times);
console.log(`\n${slow.lines.join("\n")}`);
// Not with --state: that run keeps its files apart, and may be of another repo's tests (test/runner).
if (!spent && !only && opt("--state") === undefined) saveTimes(times, ROOT);
// A slow reading is not kept as a pass: the next run times that test again, or each test of a file that is over.
if (!spent && slow.failed) {
  for (const [k] of inScope) {
    const [file, name] = k.split(" :: ");
    if (slow.keys.some((key) => key === file || (name === undefined ? key.startsWith(`${file} > `) : key === `${file} > ${name}`))) delete state.units[k];
  }
  save();
  console.log("Run again to time them again.");
}
console.log(`summary: ${count("passed")} passed / ${count("failed") + listFailed} failed / ${count("timeout")} timed out / ${count("skipped")} skipped; ${steps} command${steps === 1 ? "" : "s"}` + (spent ? `; stopped after ${STEPS} step${STEPS > 1 ? "s" : ""}, run again to resume` : bad ? "; re-run to resume" : ""));
process.exit(spent ? 3 : bad || slow.failed ? 1 : 0);
