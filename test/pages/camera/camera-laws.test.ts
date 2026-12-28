// The relight laws under a perspective camera (Phase 4 Task 23; spec Behavior 45, "Under a perspective camera, an
// existing law whose oracle cannot map the sheet to pixels reads partial and says why; it never passes unread"). Each
// page is its own folder with its camera declared (the law opens its own page): test/pages/camera-lamp, camera-shadow,
// camera-off, camera-mirror and camera-tint, all under the steep camera (test/pages/camera/scene.js `STEEP`, builder
// from a geometric criterion, notes.md: 20 degrees off the normal at the frame's near row, 60 at its far row, so a law
// that ignores the camera misreads).
//   (a) falloff passes on camera-lamp: its samples, aim and outside probe are read through the camera;
//   (b) shadow passes on camera-shadow: the raised region and the light's screen directions go through the camera;
//   (c) on camera-off (the lamp aimed into the sheet's near band, out of the camera's frame) falloff reads partial and
//       names the camera;
//   (d) mirror reads on a perspective page (camera-mirror, no tilt option): along the frame's columns, with each pixel's
//       view angle from the camera, and passes its existing verdict (relight.mirrorFit);
//   (e) an ortho page reads exactly as at the task's base: falloff and tint on test/pages/lights.html and shadow on
//       test/pages/shadow.html give the same numbers as test/pages/camera/ortho-base.json (read on dist built at 68a468a,
//       once for each kind of machine);
//   (f) tint passes on camera-tint: each pixel's region (inside 0.6 x the glow's radius, beyond 1.2 x it) is its
//       sheet distance from the glow, through the camera;
//   (g) a law that maps frame pixels to sheet texels the ortho way reads partial under the camera and names it
//       (relight.ts CAMERA_MAPS; highlight on camera-lamp).
// Camera-check rows (round 3 and fix round 1, beside the law rows; readings in src/checks/camera-checks.ts, each band
// by the gap rule over seeds 1 to 3 in src/checks/thresholds.json, read by scripts/measure.mjs kind `camera`):
//   (a2) falloff's exponent under the camera against the same call's ortho twin (?camera=ortho),
//        relight.cameraFalloffTwin;
//   (b2) shadow's side at test position 0 against the side camera.ts sheetToPixel predicts from the shadow oracle's
//        centroids (computed outside the law), relight.cameraShadowSide;
//   (b3) shadow's predicted share over its mask's share, under the camera against the ortho twin's,
//        relight.cameraShadowShare (the predicted share is the frame's pixels on shadow texels, view.ts texelsInFrame);
//   (b4) on camera-shadow?near=1, where part of the shadow lies in the near band out of frame, shadow reads partial and
//        names the camera;
//   (f2) tint's inside chroma gain under the camera against the ortho twin's, as a log ratio, relight.cameraTintTwin.
// Planted faults (one-off edits, the task report, rounds 2 and 3 and fix round 1): the mirror reading holding the view
// head-on fails (d); `law-ignores-camera` (falloff uses page points as frame points) fails (a2) but not (a), whose
// relight.falloffSlack passes its exponent 1.45 / 1.42; the shadow law's mapping ignoring the camera fails (b2) and
// (b3) but not (b), whose side test is a sign; the predicted share left in sheet texels fails (b3) and (b4); the tint
// region taken in frame pixels fails (f2), and (f) in light only; the ortho tint distance off by half a pixel fails (e).
// Readings at 960 x 600, dpr 1, t 2, text hidden: the relight check's own conditions (checkScheme). Run one row:
// npx vitest run -c vitest.pages.config.ts test/pages/camera/camera-laws.test.ts -t "\(a\)"
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { falloffTwin, shadowChecks, tintTwin } from "../../../src/checks/camera-checks.ts";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { threshold } from "../../../src/checks/threshold.ts";
import { recorded } from "../machine.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/**
 * One law's verdict on a page in one scheme at seed 1, as the relight check reads it with only that law. `query` opens
 * the page with it (`camera=ortho`: the page's ortho twin, the same call drawn flat).
 */
async function law(rel: string, name: string, scheme: Scheme, query = "") {
  const t = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const part = await checkScheme(query ? { ...t, url: `${t.url}${t.url.includes("?") ? "&" : "?"}${query}` } : t, { seed: 1 }, scheme, [name as never]);
  console.log(`CAMERA LAWS ${rel}${query ? `?${query}` : ""} ${name} ${scheme}: ${part.line}`);
  return part;
}

/** A camera page as the relight check reads it (its bar.json). */
const page = (rel: string) => resolveTarget(path.join(ROOT, rel), {}, server.url);

describe("the relight laws under a perspective camera", () => {
  it.each(SCHEMES)("(a) falloff passes on camera-lamp, its points read through the camera: %s", async (scheme) => {
    const p = await law("test/pages/camera-lamp/index.html", "falloff", scheme);
    expect(p.status, p.line).toBe("pass");
  });

  // Camera-check rows (round 3): each reads the mapping itself, beside the law's verdict, against a band set by the gap
  // rule between the honest reading and the planted fault's (src/checks/thresholds.json, each why).
  it.each(SCHEMES)("(a2) falloff's exponent under the camera matches the ortho twin's within relight.cameraFalloffTwin: %s", async (scheme) => {
    const r = await falloffTwin(page("test/pages/camera-lamp/index.html"), { seed: 1 }, scheme);
    console.log(`CAMERA CHECK (a2) ${scheme}: camera ${r.camera} ortho ${r.ortho} gap ${r.gap}`);
    expect(r.gap).toBeLessThan(threshold("relight.cameraFalloffTwin", null));
  });

  it.each(SCHEMES)("(b) shadow passes on camera-shadow, the raised region and the light's directions through the camera: %s", async (scheme) => {
    const p = await law("test/pages/camera-shadow/index.html", "shadow", scheme);
    expect(p.status, p.line).toBe("pass");
  });

  // (b2) and (b3) read src/checks/camera-checks.ts `shadowChecks`. (b2) predicts the side from the shadow oracle's
  // centroids (its shadow's and its raised region's), not from its extent: the side the law measures (shadow.side.k)
  // is a step between those two centroids, so the prediction is the same quantity (the driver confirmed this reading of
  // the owner's "near side", fix round 1). It judges test position 0 alone: at position 1 the planted mapping fault
  // reads an error of 8.3 / 8.4 px against the honest 10.7 / 10.9 (round 3), so no band there could tell them apart
  // (the reason, from the readings: task-23-report.md fix round 1, Minor 1).
  it.each(SCHEMES)("(b2, b3) shadow's side at test position 0 matches sheetToPixel's prediction from the oracle (relight.cameraShadowSide), and its predicted share over its mask's matches the ortho twin's (relight.cameraShadowShare): %s", async (scheme) => {
    const r = await shadowChecks(page("test/pages/camera-shadow/index.html"), { seed: 1 }, scheme);
    r.positions.forEach((p, k) => console.log(`CAMERA CHECK (b2) ${scheme} position ${k}: law side ${p.side} predicted ${p.predicted} error ${p.sideError}; key dir ${p.dir}`));
    r.positions.forEach((p, k) => console.log(`CAMERA CHECK (b3) ${scheme} position ${k}: predicted / mask, camera ${p.share[0]} / ${p.share[1]}, ortho ${p.share[2]} / ${p.share[3]}, |ln| ${p.shareGap}`));
    expect(r.positions[0]!.sideError).toBeLessThan(threshold("relight.cameraShadowSide", null));
    expect(Math.max(...r.positions.map((p) => p.shareGap))).toBeLessThan(threshold("relight.cameraShadowShare", null));
  });

  it("(b4) on camera-shadow?near=1 (part of the card's shadow in the near band the camera does not frame) shadow reads partial and names the camera", async () => {
    const p = await law("test/pages/camera-shadow/index.html", "shadow", "light", "near=1");
    expect(p.status, p.line).toBe("partial");
    expect(p.line).toContain("outside the frame the camera draws");
    expect(p.line).toContain("perspective camera (PaintOptions.camera");
  });

  it("(c) on camera-off the falloff law reads partial and names the camera", async () => {
    const p = await law("test/pages/camera-off/index.html", "falloff", "light");
    expect(p.status, p.line).toBe("partial");
    expect(p.line).toContain("not in the frame the camera draws");
    expect(p.line).toContain("perspective camera (PaintOptions.camera");
  });

  it("(d) mirror reads along the frame's columns with the view angle from the camera, and passes relight.mirrorFit", async () => {
    const p = await law("test/pages/camera-mirror/index.html", "mirror", "light");
    expect(p.status, p.line).toBe("pass");
    // The bands' view angles come from the camera, not from the ortho reading's tilts (0, 20, 40, 60, 80).
    const angles = Object.keys(p.measured).filter((k) => k.startsWith("mirror.share")).map((k) => Number(k.slice("mirror.share".length)));
    expect(angles.length).toBe(5);
    expect(angles.some((a) => ![0, 20, 40, 60, 80].includes(a))).toBe(true);
  });

  const BASE = JSON.parse(readFileSync(path.join(ROOT, "test/pages/camera/ortho-base.json"), "utf8")) as { base: string; machines: Record<string, Record<string, { status: string; measured: Record<string, number> }>> };
  const ORTHO = (
    [
      ["test/pages/lights.html", "falloff"],
      ["test/pages/lights.html", "tint"],
      ["test/pages/shadow.html", "shadow"],
    ] as const
  ).flatMap(([page, name]) => SCHEMES.map((scheme) => ({ page, name, scheme })));
  it.each(ORTHO)("(e) an ortho page reads exactly as at the base: $name on $page, $scheme", async ({ page, name, scheme }) => {
    const p = await law(page, name, scheme);
    const want = recorded("test/pages/camera/ortho-base.json", BASE.base, BASE.machines)[`${page} ${name} ${scheme}`]!;
    expect(p.status, p.line).toBe(want.status);
    expect(Object.keys(p.measured).sort()).toEqual(Object.keys(want.measured).sort());
    // Exact but for the last digits of the law's own arithmetic in Node: they turn on the order of two sums, not on the
    // page. One level of one 8-bit pixel moves a reading by far more.
    for (const [k, v] of Object.entries(want.measured)) expect(Math.abs(p.measured[k]! - v), `${k}: ${p.measured[k]} against ${v}`).toBeLessThanOrEqual(1e-12 * Math.abs(v));
  });

  it.each(SCHEMES)("(f) tint passes on camera-tint, its region read through the camera: %s", async (scheme) => {
    const p = await law("test/pages/camera-tint/index.html", "tint", scheme);
    expect(p.status, p.line).toBe("pass");
  });

  it.each(SCHEMES)("(f2) tint's inside chroma gain under the camera matches the ortho twin's within relight.cameraTintTwin: %s", async (scheme) => {
    const r = await tintTwin(page("test/pages/camera-tint/index.html"), { seed: 1 }, scheme);
    console.log(`CAMERA CHECK (f2) ${scheme}: camera ${r.camera} ortho ${r.ortho} |ln| ${r.gap}`);
    expect(r.gap).toBeLessThan(threshold("relight.cameraTintTwin", null));
  });

  it("(g) a law that maps pixels to texels the ortho way reads partial under the camera and names it (highlight on camera-lamp)", async () => {
    const p = await law("test/pages/camera-lamp/index.html", "highlight", "light");
    expect(p.status, p.line).toBe("partial");
    expect(p.line).toContain("perspective camera (PaintOptions.camera");
    expect(p.line).toContain("maps each frame pixel to the sheet texel under it");
  });
});
