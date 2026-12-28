import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gate } from "../../src/checks/gate.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers, decodePng } from "../../src/checks/harness.ts";
import { threshold, type ThresholdName } from "../../src/checks/threshold.ts";
import { makeSheet } from "../../src/checks/sheet.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { readFileSync } from "node:fs";
import { check as render } from "../../src/checks/render.ts";
import { check as palette } from "../../src/checks/palette.ts";
import { check as still } from "../../src/checks/still.ts";
import { check as textContrast } from "../../src/checks/text-contrast.ts";
import { expectStatuses, lawLine, lawStatus } from "../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const run = (rel: string, control?: boolean) => gate(path.join(ROOT, rel), { baseUrl: server.url, ...(control === undefined ? {} : { control }) });
const statusOf = (r: Awaited<ReturnType<typeof run>>) => Object.fromEntries(r.results.map((c) => [c.name, c.status]));

describe("plumbing checks (render, still, hygiene)", () => {
  it("core passes every check", async () => {
    const r = await run("test/pages/core.html");
    console.log(r.lines.join("\n"));
    expect(statusOf(r)).toEqual(expectStatuses({ parts: "skip", export: "skip" }));
    // The export check reads swatches only; a page without swatch.json skips it with this exact reason.
    expect(r.results.find((c) => c.name === "export")!.line).toBe("export: the page is not a swatch (no swatch.json)");
    expect(r.verdict).toBe("passed");
    expect(r.results.find((c) => c.name === "relight")!.measured["relief.heightRange.light"]).toBeGreaterThan(threshold("relight.minRelief", null));
  });

  it("still does not take a stray pointer for a page that moves at rest or draws in a hidden tab", async () => {
    const r = await still(resolveTarget(path.join(ROOT, "test/pages/stray-pointer.html"), {}, server.url), { seed: 1 });
    expect(r.status, r.line).toBe("pass");
    expect(r.measured.reducedDiff).toBe(0);
    expect(r.measured.framesBeforeFlip).toBeGreaterThan(0);
  });

  // Page-level faults break one thing in the page; engine-level faults go through __PAINT_TEST_FAULT, which
  // hygiene fails on every page that sets it, so those also fail hygiene. Nothing else may fail. Each fault must
  // also fail for its OWN reason: `reason` asserts the measured numbers behind the named check.
  type Measured = Record<string, Record<string, number>>;
  const th = (n: ThresholdName) => threshold(n, null);
  const FAULTS: [string, string, boolean, (m: Measured, lines: string[]) => void][] = [
    ["core-blank", "render", false, (m) => {
      expect(m.render!.std).toBeLessThan(th("render.blankStd"));
      // A sheet with no height at all is also under the relight check's relief floor.
      expect(m.relight!["relief.heightRange.light"]).toBeLessThanOrEqual(th("relight.minRelief"));
    }],
    ["core-dead", "render", false, (m) => {
      expect(m.render!.std).toBeGreaterThanOrEqual(th("render.blankStd"));
      expect(m.render!.aliveDiff).toBeLessThanOrEqual(th("render.aliveDiff"));
    }],
    ["core-nocompile", "render", false, (m) => expect(m.render!.errors).toBeGreaterThan(0)],
    ["core-ignores-reduced", "still", true, (m) => expect(m.still!.reducedDiff).toBeGreaterThan(th("still.reducedDiff"))],
    ["core-runs-hidden", "still", true, (m) => expect(m.still!.hiddenFrames).toBeGreaterThan(th("still.hiddenFrames"))],
    ["core-dpr3", "hygiene", true, (m) => expect(m.hygiene!.dpr).toBeGreaterThan(th("hygiene.maxDpr"))],
    ["core-nofallback", "hygiene", true, (m, lines) => {
      expect(m.hygiene!.fallbackAttr).toBe(0);
      expect(lines.find((l) => l.includes("hygiene:"))).toMatch(/data-paint/);
    }],
    ["core-hexcolour", "palette", false, (m) => {
      expect(m.palette!.staticHits).toBeGreaterThan(0);
      expect(m.palette!.movedShare).toBeGreaterThanOrEqual(th("palette.moveShare")); // the smoke test is fine
    }],
    ["core-nopalette", "palette", true, (m) => {
      expect(m.palette!.movedShare).toBeLessThan(th("palette.moveShare")); // no swap moves anything
      expect(m.palette!.staticHits).toBe(0);
      expect(m.palette!.tokenReads).toBe(0);
    }],
    // A band of 15% glazed with an accent read once in page code: the smoke test passes (the frame moves), the
    // static token-read rule (S1) fails it.
    ["core-accent-stripe", "palette", false, (m, lines) => {
      expect(m.palette!.movedShare).toBeGreaterThanOrEqual(th("palette.moveShare"));
      expect(m.palette!.tokenReads).toBeGreaterThan(0);
      expect(m.palette!.staticHits).toBe(0);
      expect(lines.find((l) => l.includes("palette:"))).toMatch(/page code reads the palette itself.*calls getComputedStyle/);
    }],
    ["core-nofinish", "banding-grain", true, (m) => expect(m["banding-grain"]!["run.dark"]).toBeGreaterThan(th("banding.maxRun"))],
    ["core-nograin", "banding-grain", false, (m) => expect(m["banding-grain"]!["grain.dark"]).toBeLessThan(th("grain.floor"))],
    ["core-grain2x", "banding-grain", false, (m) => {
      expect(Math.max(m["banding-grain"]!["grain.light"]!, m["banding-grain"]!["grain.dark"]!)).toBeGreaterThan(th("grain.ceiling"));
    }],
  ];
  it.each(FAULTS)("each core fault fails its check: %s fails %s", async (fault, named, engineLevel, reason) => {
    const r = await run(`test/faults/${fault}/index.html`);
    console.log(`${fault}\n${r.lines.join("\n")}\n${JSON.stringify(r.results.map((c) => [c.name, c.measured]))}`);
    const failing = r.results.filter((c) => c.status === "fail").map((c) => c.name).sort();
    expect(statusOf(r)[named]).toBe("fail");
    // The blank fault's sheet is flat, so relight's relief floor fails it as well, and its frame has no luminance
    // range, so text-contrast's range floor fails it too (light range 0.044, under 0.07). detail fails it in light
    // only: with the finish grain off (Phase 2 Task 2c) its light frame at detail 0 is nearly flat, so its fine share is
    // almost all of its energy, and the share falls as the dial adds coarser energy (seed 1: 0.997 / 0.385 / 0.176, not
    // strict); in dark it rises (rise 0.961) and passes. The check's status is the worse scheme's (joinSchemes), so
    // detail still fails overall and stays in this exact list.
    const alsoFails = fault === "core-blank" ? ["detail", "relight", "text-contrast"] : [];
    expect(failing).toEqual([...new Set([named, ...(engineLevel ? ["hygiene"] : []), ...alsoFails])].sort());
    // A page whose paint call threw has no hook, so the checks that need it are partial; every other fault leaves none.
    // core-accent-stripe is the one exception (driver ruling, Task 2d): its 15% glaze band is a second material slot
    // across the dark lamp's pool, and 5 of the 8 on-page falloff samples sit on it. The falloff fit leaves out samples
    // on a slot other than the pool's (the pool-slot rule), which drops the fit rms from 0.2615 to 0.0153, but only 3
    // samples remain and the law needs 4. So relight is honestly partial there; lowering the minimum would be a limit
    // change, and moving the band would rig the fault. Every other core fault leaves none. Since 04c9ee8 the lamp's aim
    // probe runs before the sample count and its aim lands on the glaze band too, so the line names that reason first;
    // the row still pins the 3 samples and the 5 left out on the other slot, the facts the ruling rests on.
    if (fault === "core-accent-stripe") {
      expect(r.results.filter((c) => c.status === "partial").map((c) => c.name)).toEqual(["relight"]);
      expect(lawStatus(r.results.find((c) => c.name === "relight")!, "falloff", { scheme: "dark" })).toBe("partial");
      expect(lawLine(r.results.find((c) => c.name === "relight")!, "falloff", { scheme: "dark" })).toMatch(/^falloff PARTIAL \(the lamp's aim point lands on a material slot other than the pool's slot 0, which the lamp's samples leave out; exponent [\d.]+ \(inverse square is 2\) over 3 samples \(0 left out over ink, 5 on a material slot other than the pool's slot 0\)/);
    } else if (fault !== "core-nocompile") expect(r.results.some((c) => c.status === "partial")).toBe(false);
    reason(Object.fromEntries(r.results.map((c) => [c.name, c.measured])), r.lines);
  });

  // What no other check sees: a part the page declares and never draws, and a value that is not a number, which 8 bits show as a
  // colour like any other. A missing part is partial, not a failure: it may come at a time no check reads.
  const UNSEEN: [fault: string, status: "fail" | "partial", says: RegExp][] = [
    ["core-undrawn-material", "partial", /^render: material \S+ \(slot 1\) draws no pixel at any time read/],
    ["core-ink-nowhere", "partial", /^render: fields\.text finds no words at \.printed at any time read/],
    ["core-ink-hidden", "partial", /^render: fields\.text prints none of the words at title at any time read/],
    ["core-no-end", "fail", /^render: \d+ pixel\(s\) or sheet texel\(s\) hold a value that is not a finite number/],
    ["core-nan-dark", "fail", /^render: \d+ pixel\(s\) or sheet texel\(s\) hold a value that is not a finite number/],
    ["core-nan-colour", "fail", /^render: \d+ pixel\(s\) or sheet texel\(s\) hold a value that is not a finite number/],
    ["core-nan-rough", "fail", /^render: \d+ pixel\(s\) or sheet texel\(s\) hold a value that is not a finite number/],
    ["core-nan-height", "fail", /^render: \d+ pixel\(s\) or sheet texel\(s\) hold a value that is not a finite number/],
  ];
  it.each(UNSEEN)("render does not pass %s: %s", async (fault, status, says) => {
    const r = await render(resolveTarget(path.join(ROOT, "test/faults", fault), {}, server.url), {});
    console.log(`${fault}: ${r.status} | ${r.line}`);
    expect(r.status, r.line).toBe(status);
    expect(r.line).toMatch(says);
    // Half the page, and nothing else wrong with it.
    if (status === "fail") expect(r.measured.notFinite).toBeGreaterThan(960 * 600 * 0.4);
    expect(r.line).not.toMatch(/blank|dead|page error/);
  });

  it("render passes a light far over what a frame holds: it is a number, however bright", async () => {
    const r = await render(resolveTarget(path.join(ROOT, "test/pages/over-white.html"), {}, server.url), {});
    expect(r.status, r.line).toBe("pass");
    expect(r.measured.notFinite).toBe(0);
  });

  it("a page that ignores its tokens fails palette though its file cannot be found to scan", async () => {
    const page = resolveTarget(path.join(ROOT, "test/faults/core-nopalette"), {}, server.url);
    const r = await palette({ ...page, file: path.join(ROOT, "gone.html") }, {});
    expect(r.status, r.line).toBe("fail");
    expect(r.line).toMatch(/the frame ignores the page's tokens: .* \(the page's own file is not at .*gone\.html/);
  });

  it("text bar.json declares fails the text check when the page has none, and is only named when the page hides it", async () => {
    const page = resolveTarget(path.join(ROOT, "test/pages/core.html"), {}, server.url);
    const text = (always: string[], query = "") => textContrast({ ...page, url: page.url + query, bar: { seeds: [1], detail: 0.5, alive: { t0: 1, t1: 2 }, text: { always, lit: [] } } as unknown as typeof page.bar }, {});
    const renamed = await text(["h1", ".renamed"]);
    expect(renamed.status, renamed.line).toBe("fail");
    expect(renamed.line).toContain("light: bar.json declares text that is not in the page: .renamed;");
    // A script takes no space on the page, as text a view hides does not.
    const hidden = await text(["h1", "script"]);
    expect(hidden.status, hidden.line).toBe("pass");
    expect(hidden.line).toMatch(/light: .*script not shown here, so not scored, always h1/);
    // Nor does text at opacity 0, which waits for a later beat; text in a clear colour is there to be read, and is not.
    const faded = await text(["h1", ".later"], "?later=opacity:0");
    expect(faded.status, faded.line).toBe("pass");
    expect(faded.line).toMatch(/light: .*\.later not shown here, so not scored, always h1/);
    const clear = await text(["h1", ".later"], "?later=color:transparent");
    expect(clear.status, clear.line).toBe("fail");
    expect(clear.line).toMatch(/light: always p "Text for a later beat\." \(html\) reaches 1\.00:1/);
    // With all of it hidden nothing was scored, so the check cannot say the text reads.
    const none = await text(["script"]);
    expect(none.status, none.line).toBe("partial");
    expect(none.line).toContain("light: none of the text bar.json declares is shown (script)");
  });

  it("control is quiet in control mode", async () => {
    const r = await run("controls/spectral-drape", true);
    console.log(r.lines.join("\n"));
    expect(statusOf(r)).toEqual(expectStatuses({ palette: "skip", hygiene: "skip", relight: "skip", detail: "skip", flash: "skip", parts: "skip", export: "skip" }));
    expect(r.results.find((c) => c.name === "export")!.line).toBe("export: a control is not a swatch");
    expect(r.lines).toContain("control: quiet");
    expect(r.verdict).toBe("passed");
    expect(r.results.find((c) => c.name === "text-contrast")!.measured.range).toBeGreaterThanOrEqual(threshold("text.rangeFloor", null));
  });

  it("sheet writes a labelled grid", async () => {
    const out = path.join(ROOT, "out", "core-sheet.png");
    const info = await makeSheet(path.join(ROOT, "test/pages/core.html"), out, { baseUrl: server.url });
    const png = decodePng(readFileSync(out));
    console.log(`sheet: ${info.cells} cells, ${png.w}x${png.h}`);
    expect(info.cells).toBe(36);
    expect(png.w).toBeGreaterThan(800);
    expect(png.h).toBeGreaterThan(600);
  });
});
