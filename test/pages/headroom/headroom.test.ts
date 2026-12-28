// The headroom law (Phase 4 Task 16 part B), on two pages: test/pages/headroom (a pale matte sheet under a key at level
// 4) and test/pages/headroom-lamp (the same sheet under a lamp at level 3 at its aim point). Each row is one page in one
// scheme at seed 1, read by the headroom law alone (`checkScheme`'s `only`); a reading takes about 17 s (three linear
// reads and three display frames of 960 x 600), so each row stays well under the page suite's 120 s:
//   1. both pages pass the law, light and dark;
//   2. each planted fault fails its letter, light and dark, on both pages: test/faults/linear-clamped and
//      linear-clamped-lamp (light cut at 1.0) fail (a) and (b); linear-shouldered and linear-shouldered-lamp (the
//      display's shoulder left in) fail (a); linear-encoded and linear-encoded-lamp (the sRGB encode left in) fail (c);
//   3. (e) `?nofloat=1` (no float render targets) reads the law partial, and the line names float render targets.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/headroom/headroom.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { partsAt } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The headroom law alone on `rel` (with `query`, if any) in one scheme at seed 1. */
async function headroomOn(rel: string, scheme: "light" | "dark", query = "") {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const target = query ? { ...t, url: `${t.url.split("?")[0]}?${query}` } : t;
  const part = await checkScheme(target, { seed: 1 }, scheme, ["headroom"]);
  console.log(`${rel}${query ? `?${query}` : ""} ${scheme}: ${part.line}`);
  return part;
}

const PAGES = ["test/pages/headroom", "test/pages/headroom-lamp"] as const;
const SCHEMES = ["light", "dark"] as const;
const lampOf = (page: string) => (page.endsWith("-lamp") ? "-lamp" : "");

describe("headroom: the law on its pages", () => {
  for (const page of PAGES)
    for (const scheme of SCHEMES)
      it(`(pass) ${page} passes the headroom law (${scheme})`, async () => {
        const part = await headroomOn(page, scheme);
        expect(part.status, part.line).toBe("pass");
      });
});

/**
 * Each fault and the letters it must fail. The extra letters each also fails, not asserted (scripts/measure.mjs kind
 * headroom, fix round 1 of Task 16 part B, both pages, both schemes, seeds 1 to 3; bounds (a) 0.087, (b) 1 + 2^-10,
 * (c) 1.5):
 * - linear-clamped (and -lamp): also (c), 8.411 levels;
 * - linear-shouldered: also (b), 0.99916 to 0.99940, and (c), 8.798; linear-shouldered-lamp: also (b), 1, and (c), 8.798;
 * - linear-encoded: also (a), 0.6020 to 0.6023 ((b) passes, 1.498 to 1.512); linear-encoded-lamp: also (a), 0.6368 to
 *   0.6380 ((b) passes, 3.24 to 3.34).
 */
const FAULTS: [string, ("a" | "b" | "c")[]][] = [
  ["linear-clamped", ["a", "b"]],
  ["linear-shouldered", ["a"]],
  ["linear-encoded", ["c"]],
];

describe("headroom: each planted fault fails its letter", () => {
  for (const page of PAGES)
    for (const [fault, letters] of FAULTS)
      for (const scheme of SCHEMES)
        it(`(fault) ${fault}${lampOf(page)} fails (${letters.join(") and (")}) (${scheme})`, async () => {
          const part = await headroomOn(`test/faults/${fault}${lampOf(page)}`, scheme);
          expect(part.status, part.line).toBe("fail");
          for (const l of letters) expect(partsAt(part, "fail", l), part.line).toEqual([l]);
        });
});

describe("headroom: no float render targets", () => {
  for (const page of PAGES)
    it(`(e) ${page}?nofloat=1 reads the law partial and names float render targets`, async () => {
      const part = await headroomOn(page, "light", "nofloat=1");
      expect(part.status, part.line).toBe("partial");
      expect(part.line).toContain("float render targets");
    });
});
