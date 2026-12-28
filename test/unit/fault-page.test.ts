// The planted faults that are a switch on the live page (src/checks/fault-page.ts).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { faultSwitch, livePage, openedAs } from "../../src/checks/fault-page.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";

const DIR = path.resolve(import.meta.dirname, "../faults");
const folders = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

/** Pages that turn an engine switch on and also differ from the live page, each with what differs. */
const EDITED: Record<string, string> = {
  "gobo-tilt-slide": "its window is turned 10 degrees in its plane, which the fault then slides along the wrong line",
  "carry-material-rest-ignored": "it picks the switch by the material in its query",
  "palette-named-stale": "a sky of named tokens alone, which no live page has",
};

describe("switched faults", () => {
  it("every fault folder is one switch or one page, never both and never neither", () => {
    const bad = folders.filter((f) => existsSync(path.join(DIR, f, "fault.json")) === existsSync(path.join(DIR, f, "index.html")));
    expect(bad).toEqual([]);
  });

  it("every switch is one the engine knows, on a page that exists and is not itself a fault", () => {
    for (const f of folders) {
      const s = faultSwitch(path.join(DIR, f));
      if (!s) continue;
      expect(TEST_FAULTS, f).toContain(s.switch);
      expect(s.page, f).toMatch(/^(bars|swatches|test\/pages)\//);
      expect(existsSync(livePage(s)), `${f}: ${s.page}`).toBe(true);
    }
  });

  it("a page that only turns a switch on is a fault.json, not a copy", () => {
    const pages = folders.filter((f) => existsSync(path.join(DIR, f, "index.html")) && readFileSync(path.join(DIR, f, "index.html"), "utf8").includes("__PAINT_TEST_FAULT"));
    expect(pages.sort()).toEqual(Object.keys(EDITED).sort());
  });

  it("opens the live page with the switch set before any page script, the caller's query over the fault's", () => {
    const at = (p: string) => openedAs(new URL(`http://h:1/${p}`));
    expect(at("test/faults/relight-10-foil-card-iridescence-clock/index.html?seed=2")).toEqual({
      url: new URL("http://h:1/bars/10-foil-card/index.html?seed=2"),
      init: 'globalThis.__PAINT_TEST_FAULT = "iridescence-clock";',
    });
    expect(at("test/faults/film-no-angle-steel/index.html?ior=2").url.searchParams.get("ior")).toBe("2");
    expect(at("test/faults/film-no-angle-steel/index.html").url.searchParams.get("base")).toBe("metal");
    expect(at("test/faults/detail-dark-04-paper-shred/index.html").init).toMatch(/^if \(matchMedia\("\(prefers-color-scheme: dark\)"\)\.matches\) /);
  });

  it("leaves every other page alone", () => {
    for (const p of ["bars/10-foil-card/index.html", "test/faults/core-dead/index.html", "test/faults", "test/faults/", "test/faults/none/index.html", "test/faults/core-dpr3/../../../package.json"])
      expect(openedAs(new URL(`http://h:1/${p}`)).init, p).toBeUndefined();
  });

  it("resolves to the live page's files and bar, under the fault's own url", () => {
    const t = resolveTarget(path.join(DIR, "relight-10-foil-card-iridescence-clock"), {}, "http://h:1");
    expect(t.url).toBe("http://h:1/test/faults/relight-10-foil-card-iridescence-clock/index.html");
    expect(path.relative(path.resolve(DIR, "../.."), t.file!)).toBe(path.join("bars", "10-foil-card", "index.html"));
    expect(t.bar!.id).toBe("10-foil-card");
    // A folder with its own bar.json keeps it: the fault is in that file.
    expect(resolveTarget(path.join(DIR, "relight-bar-omits-law"), {}, "http://h:1").bar!.id).toBe("relight-bar-omits-law");
  });
});
