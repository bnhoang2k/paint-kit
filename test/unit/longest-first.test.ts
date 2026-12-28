// The order of the page tests' files (test/pages/longest-first.ts): the longest first, a new file before all of them.
import path from "node:path";
import { expect, it } from "vitest";
import type { TestSpecification, Vitest } from "vitest/node";
import LongestFirst, { longestFirst, type Times } from "../pages/longest-first.ts";

const times: Times = { "a.test.ts": { one: 5, two: 6 }, "b.test.ts": { one: 90 }, "c.test.ts": { one: 1 } };

it("runs the longest file first, by all its tests together", () => {
  expect(longestFirst(["a.test.ts", "c.test.ts", "b.test.ts"], times)).toEqual(["b.test.ts", "a.test.ts", "c.test.ts"]);
});

it("runs a file with no recorded time before the others, and keeps every file", () => {
  expect(longestFirst(["a.test.ts", "new2.test.ts", "b.test.ts", "new1.test.ts"], times)).toEqual(["new1.test.ts", "new2.test.ts", "b.test.ts", "a.test.ts"]);
});

it("is the order the page tests use, read from their recorded times", async () => {
  const { default: config } = await import("../../vitest.pages.config.ts");
  expect((config as { test: { sequence?: { sequencer?: unknown } } }).test.sequence?.sequencer).toBe(LongestFirst);
  const spec = (file: string) => ({ moduleId: path.join(import.meta.dirname, "../..", file) }) as TestSpecification;
  // By name alone, and by a time it failed to look up, core.test.ts would be first.
  const [core, footprint] = [spec("test/pages/core.test.ts"), spec("test/pages/footprint/footprint.test.ts")];
  expect(await new LongestFirst({} as Vitest).sort([core, footprint])).toEqual([footprint, core]);
});
