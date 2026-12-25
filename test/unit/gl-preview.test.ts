// The GPU preview mode (`--gl metal`, PK_GL=metal): it launches Chromium on the machine's GPU, and a gate run in it is
// never a pass. The default (SwiftShader) launch arguments must stay as they were, byte for byte.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gate } from "../../src/checks/gate.ts";
import { PREVIEW_LINE, glMode, launchArgs, parseGlMode, setGlMode } from "../../src/checks/harness.ts";
import { REPO_ROOT } from "../../src/checks/root.ts";
import type { CheckEntry, CheckResult } from "../../src/checks/types.ts";

afterEach(() => setGlMode(undefined));

// The arguments harness.ts passed before the preview mode existed, written out in full.
const DEFAULT_WEBGL = [
  "--force-color-profile=srgb",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--ignore-gpu-blocklist",
  "--enable-webgl",
];
const DEFAULT_NO_WEBGL = ["--force-color-profile=srgb", "--disable-webgl", "--disable-webgl2"];

describe("GL mode flags", () => {
  it("the default launch arguments are unchanged, byte for byte", () => {
    expect(JSON.stringify(launchArgs(true))).toBe(JSON.stringify(DEFAULT_WEBGL));
    expect(JSON.stringify(launchArgs(true, "swiftshader"))).toBe(JSON.stringify(DEFAULT_WEBGL));
    expect(JSON.stringify(launchArgs(false))).toBe(JSON.stringify(DEFAULT_NO_WEBGL));
    expect(JSON.stringify(launchArgs(false, "metal"))).toBe(JSON.stringify(DEFAULT_NO_WEBGL)); // no WebGL means no GL to pick
  });

  it("metal swaps SwiftShader for ANGLE's Metal backend and keeps the colour profile", () => {
    expect(launchArgs(true, "metal")).toEqual(["--force-color-profile=srgb", "--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-webgl"]);
  });

  it("parses the mode name: empty is the default, an unknown name throws", () => {
    expect(parseGlMode(undefined)).toBe("swiftshader");
    expect(parseGlMode("")).toBe("swiftshader");
    expect(parseGlMode("swiftshader")).toBe("swiftshader");
    expect(parseGlMode("metal")).toBe("metal");
    expect(() => parseGlMode("gpu")).toThrow(/unknown GL mode "gpu"/);
  });

  it("setGlMode wins over PK_GL, and PK_GL is read when nothing is set", () => {
    const before = process.env.PK_GL;
    try {
      process.env.PK_GL = "metal";
      expect(glMode()).toBe("metal");
      setGlMode("swiftshader");
      expect(glMode()).toBe("swiftshader");
      setGlMode(undefined);
      delete process.env.PK_GL;
      expect(glMode()).toBe("swiftshader");
    } finally {
      if (before === undefined) delete process.env.PK_GL;
      else process.env.PK_GL = before;
    }
  });
});

const fake = (status: CheckResult["status"]): CheckEntry => ({
  name: "render",
  run: async () => ({ name: "render", status, line: `render: ${status}`, measured: {} }),
  control: { skip: "unit" },
});
const noParts = async () => "parts: unit";

describe("a preview gate run is never a pass", () => {
  const target = path.join(REPO_ROOT, "test/pages/core.html");

  it("the default mode still says passed", async () => {
    const r = await gate(target, {}, [fake("pass")], noParts);
    expect(r.verdict).toBe("passed");
    expect(r.lines.join("\n")).not.toMatch(/^preview/m);
  });

  it("a preview of all-quiet checks says preview, with the warning as its first line", async () => {
    setGlMode("metal");
    const r = await gate(target, {}, [fake("pass")], noParts);
    expect(r.verdict).toBe("preview");
    expect(r.lines[0]).toBe(PREVIEW_LINE);
    expect(r.lines[0]).toBe("preview: metal GL, thresholds were measured on SwiftShader; this is not a pass");
    expect(`${r.verdict}\n${r.lines.join("\n")}`).not.toMatch(/\bpassed\b/);
  });

  it("a preview with a failing or partial check still says preview", async () => {
    setGlMode("metal");
    expect((await gate(target, {}, [fake("fail")], noParts)).verdict).toBe("preview");
    expect((await gate(target, {}, [fake("partial")], noParts)).verdict).toBe("preview");
  });
});

describe("paint-kit gate --gl", () => {
  const cli = path.join(REPO_ROOT, "src/cli/paint-kit.ts");
  const run = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(process.execPath, [cli, ...args], { cwd: REPO_ROOT, encoding: "utf8", env: { ...process.env, PK_GL: "", ...env }, timeout: 100_000 });

  it("an unknown --gl is a usage error (exit 2, no verdict)", () => {
    const r = run(["gate", "bars/02-denim-zip", "--gl", "gpu"]);
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/unknown GL mode "gpu"/);
  });

  // One cheap check on a real bar, on the real GPU path. Never "passed", exit 2 even though the check is quiet.
  it("--gl metal and PK_GL=metal print the preview line first, end with preview and exit 2", () => {
    for (const r of [run(["gate", "bars/02-denim-zip", "--seeds", "1", "--checks", "hygiene", "--gl", "metal"]), run(["gate", "bars/02-denim-zip", "--seeds", "1", "--checks", "hygiene"], { PK_GL: "metal" })]) {
      expect(r.status).toBe(2);
      const lines = r.stdout.trim().split("\n");
      expect(lines[0]).toBe(PREVIEW_LINE);
      expect(lines[lines.length - 1]).toMatch(/^preview, as a part: hygiene/);
      expect(r.stdout).not.toMatch(/\bpassed\b/);
      expect(r.stdout).toMatch(/^pass\s+hygiene:/m); // the check itself was quiet; the run still is not a pass
    }
  });
});
