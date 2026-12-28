// The GPU preview mode through the command, on real pages: it is never a pass (test/unit/gl-preview.test.ts holds the rest).
import { spawnSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";
import { PREVIEW_LINE } from "../../src/checks/harness.ts";
import { REPO_ROOT } from "../../src/checks/root.ts";

const run = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, [path.join(REPO_ROOT, "src/cli/paint-kit.ts"), ...args], { cwd: REPO_ROOT, encoding: "utf8", env: { ...process.env, PK_GL: "", ...env }, timeout: 100_000 });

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
