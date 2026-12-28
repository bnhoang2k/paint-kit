// The detail check's laws (src/checks/detail.ts `judge`): it forgives a page that fails relight at detail 0 and at its own
// detail alike, so its result carries each law as it read at detail 0. Relight is faked; no page is opened.
import { expect, it, vi } from "vitest";
import type { CheckOpts, LawOutcome, Target } from "../../src/checks/types.ts";

const law = (name: LawOutcome["law"], status: LawOutcome["status"]): LawOutcome => ({ law: name, status, line: `${name} ${status}`, parts: [] });
const page = (laws: LawOutcome[]) => ({ scheme: "light", status: laws.some((l) => l.status === "fail") ? "fail" : laws.some((l) => l.status === "partial") ? "partial" : "pass", line: "", measured: {}, laws });
let atOwn = page([]);
const missed = page([law("mirror", "fail"), law("footprint", "fail")]);
let atZero = missed;
vi.mock("../../src/checks/relight.ts", () => ({ checkScheme: async (_t: Target, opts: CheckOpts) => (opts.detail === 0 ? atZero : atOwn) }));

const { judge } = await import("../../src/checks/detail.ts");
const run = () => judge({ url: "http://unused/", bar: null, control: false }, {}, "light", 0.05, null, [1, 2, 3], null, undefined);

it("fails a page whose laws hold at its own detail and not at detail 0", async () => {
  atOwn = page([law("mirror", "pass"), law("footprint", "pass")]);
  expect(await run()).toMatchObject({ status: "fail", laws: atZero.laws });
});

it("forgives a page that misses a law at its own detail too, and still names every law that fails at detail 0", async () => {
  atOwn = page([law("mirror", "pass"), law("footprint", "fail")]);
  const r = await run();
  expect(r.status).toBe("pass");
  expect(r.laws!.filter((l) => l.status === "fail").map((l) => l.law)).toEqual(["mirror", "footprint"]);
});

it("does not pass a page whose laws are measured at its own detail and not at detail 0; relight itself reports a page not measured at either", async () => {
  atZero = page([law("mirror", "partial")]);
  atOwn = page([law("mirror", "pass")]);
  expect((await run()).status).toBe("partial");
  atOwn = page([law("mirror", "partial")]);
  expect((await run()).status).toBe("pass");
  atZero = missed;
});
