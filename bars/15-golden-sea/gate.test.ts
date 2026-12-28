// Bar 15 (golden sea): the gate passes on this bar, at every seed in bar.json before a release and at the first before a
// merge. Its page is the slowest of the bars: the footprint law draws the sea at 4x at 16 moments, and detail reads every
// law again at detail 0. So relight and detail have a test for each scheme. They are not split by law: a list of laws takes
// the place of the page's own, so a law missing from it would not be read. The checks do not read each other, so the tests
// of a seed together assert what one gate at that seed asserts.
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS, gate, type GateOpts } from "../../src/checks/gate.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { seedsToRun } from "../../test/pages/seeds.ts";
import { partText, partsAt } from "../../test/verdict.ts";

const BAR = path.resolve(import.meta.dirname);

afterAll(async () => {
  await closeBrowsers();
});

const PARTS: [string, (check: string) => boolean, GateOpts][] = [
  ["the other checks", (c) => !["relight", "detail", "flash"].includes(c), {}],
  ["flash", (c) => c === "flash", {}],
  ...["relight", "detail"].flatMap((check) =>
    (["light", "dark"] as const).map((scheme): [string, (c: string) => boolean, GateOpts] => [`${check}, ${scheme},`, (c) => c === check, { schemes: [scheme] }]),
  ),
];

// The one miss the owner accepted (2026-12-02, notes.md "Open for the owner"): at seed 3 the footprint law's (b), the far
// water's mean light against the 4x picture's, reads over its limit of 0.012. relight fails by it. detail reads the laws
// again at detail 0 and forgives a page that fails them at its own detail too, so its verdict says nothing at this seed:
// the laws it read are asserted here. Only this miss may show, and no larger than a cloud machine read on 2026-12-27.
// When it closes, this goes and the seed is judged as the others.
const MISS = { seed: 3, law: "footprint", part: "b", read: { relight: { light: 0.0128, dark: 0.0123 }, detail: { light: 0.0146, dark: 0.0142 } } } as const;
/** How far two kinds of machine read one page apart: the Mac read relight's as 0.0127 and 0.0121. */
const MACHINES_APART = 0.0002;

describe("15-golden-sea", () => {
  for (const seed of seedsToRun())
    for (const [label, runs, opts] of PARTS) {
      const check = (["relight", "detail"] as const).find(runs);
      const missed = seed === MISS.seed && check !== undefined;
      it(missed ? `${label} passes at seed ${seed} but for the miss the owner accepted` : `${label} passes at seed ${seed}`, async () => {
        const r = await gate(BAR, { seeds: [seed], ...opts }, CHECKS.filter((c) => runs(c.name)));
        const text = r.lines.join("\n");
        console.log(text);
        if (!missed) return void expect(r.verdict, text).toBe("passed");
        expect(r.verdict, text).toBe(check === "relight" ? "failed: 1" : "passed");
        const read = r.results[0]!;
        expect(read.laws?.length, text).toBeGreaterThan(1);
        for (const l of read.laws!) expect(l.status, l.line).toBe(l.law === MISS.law ? "fail" : "pass");
        expect(partsAt(read, "fail", "ab", MISS.law), text).toEqual([MISS.part]);
        const off = Number(/off by ([\d.]+), not under/.exec(partText(read, MISS.part, "fail", MISS.law))?.[1]);
        expect(off, text).toBeLessThanOrEqual(MISS.read[check][opts.schemes![0] as "light" | "dark"] + MACHINES_APART);
      });
    }
});
