// Every swatch the kit keeps, through the whole gate. The list is read from disk, so a new swatch is held without a line here,
// and none is excused by name: the one way out of the relief law, `plain`, is a claim on the page that the law tests.
// One test per seed for the quick checks and for each slow one, each under the 120 s limit. `flash` runs at the first seed: `still`
// holds the page to one frame over time at every seed, so a second seed has nothing more to step through.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, gate } from "../../src/checks/gate.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { REPO_ROOT } from "../../src/checks/root.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { SCHEMES } from "../../src/checks/types.ts";
import { loadSwatch } from "../../src/swatch.ts";
import { lawStatus } from "../verdict.ts";
import { seedsToRun } from "./seeds.ts";

const DIR = path.join(REPO_ROOT, "swatches");
const SWATCHES = readdirSync(DIR).filter((n) => existsSync(path.join(DIR, n, "swatch.json")));
const SLOW = ["detail", "flash", "export"];
// A swatch may have no text, sets no `kitOnly`, and may claim plain paint (the relief law's one way out, asserted below). Any other
// check that skips one has stopped reading it.
const MAY_SKIP = ["text-contrast", "parts", "relight"];
const QUICK = CHECKS.map((c) => c.name).filter((n) => !SLOW.includes(n));

let server: Awaited<ReturnType<typeof serveRoot>>;
beforeAll(async () => {
  server = await serveRoot(REPO_ROOT);
});
afterAll(async () => {
  await closeBrowsers();
  await server.close();
});

async function holds(name: string, seed: number, checks: string[]) {
  const r = await gate(path.join(DIR, name), { baseUrl: server.url, seeds: [seed], checks });
  for (const c of r.results) if (c.status !== "skip" || !MAY_SKIP.includes(c.name)) expect(c.status, `${name} seed ${seed}: ${c.line}`).toBe("pass");
  return r;
}

describe.each(SWATCHES)("swatches/%s", (name) => {
  const seeds = seedsToRun(loadSwatch(path.join(DIR, name)).seeds);
  it.each(seeds)("passes every quick check at seed %i, relief judged or claimed plain", async (seed) => {
    const relight = (await holds(name, seed, QUICK)).results.find((c) => c.name === "relight")!;
    const plain = /relief skip \(plain paint: /.test(relight.line);
    for (const scheme of SCHEMES) expect(lawStatus(relight, "relief", { scheme }), relight.line).toBe(plain ? "skip" : "pass");
  });
  it.each(seeds)("passes detail at seed %i", async (seed) => {
    await holds(name, seed, ["detail"]);
  });
  it.each(seeds)("passes export at seed %i", async (seed) => {
    await holds(name, seed, ["export"]);
  });
  it("passes flash at its first seed", async () => {
    await holds(name, seeds[0]!, ["flash"]);
  });
});
