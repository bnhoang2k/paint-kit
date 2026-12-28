// The shadow law: what is raised keeps the light off what lies behind it.
//
// - shadow (Phase 2 Task 7): on the light that casts (the one whose props have a `shadow`; none is partial, as there
//   is no shadow to read). Moving the light moves the shadow the other way; a raised surface darkens what lies under
//   it on the far side; no shadow where nothing is raised. At each of the light's two test positions the frame is
//   taken with the shadow on and with `setLight(i, { shadow: null })` (the same light, no shadow), every other light as
//   declared. The shadow mask is the pixels darker with it on by more than `relight.shadowDark`, read as the relative
//   darkening (off - on) / off in linear luminance, so a dark palette's shadow reads as deep as a light one's
//   (`shadowMask`; its deepest darkening is `shadow.depth.<k>`). Everything else is the same in both frames, so it
//   reads 0 there. The sheet's own height says where a shadow should be: `shadowOracle` marches the sheet (read at its
//   full resolution, in the page) toward the light exactly as the shading pass does (shade.ts SHADOW_MARCH), with a
//   hard edge, and gives the share of the frame its height blocks (`shadow.predicted.<k>`) and the raised region: the
//   texels above the middle of the sheet's height range. A bare-ground texel (coverage 0) receives the shadow only
//   when the light's `shadow.ground` is on, as the shading pass draws it; otherwise it is never in the predicted
//   share (it still blocks by its height). The verdict (`shadowVerdict`):
//   Floor: a sheet whose height range (`sheet()`, as the relief law reads it) is at or under `relight.minRelief` is
//   flat. Its mask share must be under `relight.shadowNone` at both positions, else the law fails (a shadow where
//   nothing is raised); under it, the law is partial (nothing is raised, so there is nothing to judge). A raised sheet
//   whose height blocks the light over less than `relight.shadowNone` of the frame at both positions (a gentle warp
//   under a high lamp) is judged the same way. Blocked at one position only: partial.
//   Otherwise, at both positions, the mask must cover at least `relight.shadowNone` of the frame (else the light casts
//   no shadow where its height blocks it), and:
//   (a) its centroid sits on the far side of the raised region's centroid from the light: the signed distance along
//   the screen direction away from the light (a key: its direction's x and y, screen y down; a lamp: from its foot,
//   the page point under the bulb, through the raised centroid) is above 0 (`shadow.side.<k>`, px);
//   (b) between the positions it moves against the light's screen move (a key: its direction's change; a lamp: its
//   foot's) by at least `relight.shadowShift` px (`shadow.shift`). A shadow painted into the colour, or held where
//   the light was declared, stays put; one cast on the light's side moves with it.
import { pageToSheet } from "../../engine/lights/lamp.ts";
import { SHADOW_MARCH } from "../../engine/shade.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { type Ctx, json, type LawResult, type LightInfo, shadowLight, shot } from "./ctx.ts";
import { linLum } from "./pixels.ts";
import { SHEET_READ } from "./surface.ts";
import { cameraWhy, frameStep, hostVerdict, lawCamera, type LawView, pageToFrame, texelsInFrame } from "./view.ts";

/** The shadow mask: pixels darker with the shadow on than off by more than `dark` (relative, in linear luminance). */
export type ShadowMaskReading = { share: number; centroid: [number, number] | null; depth: number };

/**
 * The shadow law's mask from the frames with the shadow on and off: its share of the frame, its centroid in px, and
 * the deepest relative darkening on the frame (`depth`, with or without a mask). A pixel black in the off frame cannot
 * be read as a share of its light and is left out; a pixel the shadow lightens is not darker and is not kept.
 */
export function shadowMask(on: Rgba, off: Rgba, dark: number): ShadowMaskReading {
  const a = linLum(on);
  const b = linLum(off);
  let n = 0;
  let sx = 0;
  let sy = 0;
  let depth = 0;
  for (let y = 0; y < on.h; y++)
    for (let x = 0; x < on.w; x++) {
      const o = (y * on.w + x) * 4;
      const lb = b(o);
      if (lb <= 0) continue;
      const d = (lb - a(o)) / lb;
      if (d > depth) depth = d;
      if (d > dark) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
      }
    }
  return { share: n / (on.w * on.h), centroid: n ? [sx / n, sy / n] : null, depth };
}

/**
 * How far the shadow law's mask (`shadowMask`, the same pixels) reaches along the unit screen direction `away` (px,
 * y down): the largest projection of a mask pixel's centre on `away`, null with no mask. Host mode's quality reads it
 * at two qualities at the same light position (test/pages/host/quality.test.ts): a march that keeps its reach keeps it.
 */
export function shadowReach(on: Rgba, off: Rgba, dark: number, away: [number, number]): number | null {
  const a = linLum(on);
  const b = linLum(off);
  let far: number | null = null;
  for (let y = 0; y < on.h; y++)
    for (let x = 0; x < on.w; x++) {
      const o = (y * on.w + x) * 4;
      const lb = b(o);
      if (lb <= 0 || (lb - a(o)) / lb <= dark) continue;
      const p = (x + 0.5) * away[0] + (y + 0.5) * away[1];
      if (far === null || p > far) far = p;
    }
  return far;
}

/**
 * What the sheet's height says about a shadow: see `shadowOracle`. Points are page fractions (x right, y down);
 * `raisedZ` is the raised region's mean height (short-side units), `hit` the shadow texels' indices when asked for.
 */
export type ShadowGeometry = { share: number; centroid: [number, number] | null; raised: [number, number] | null; raisedZ: number; hit?: number[] };

/**
 * The geometric shadow the sheet's height casts, as the shading pass's march (shade.ts SHADOW_MARCH) finds it with a
 * hard edge: from each texel, `march.steps` samples toward the light, evenly from `march.start` texels out to where
 * the ray has risen to `march.top` (or, for a lamp, to its foot), the texel in shadow when a sample's height stands
 * above the ray. `light` is a key's `dir` (x right, y up, z toward the viewer) or a lamp's `at` (the page frame:
 * x, y fractions with y down, z height in short-side units). Gives the share of texels in shadow and their centroid,
 * and the raised region's centroid: the texels above the middle of the height range (null on a sheet of one height),
 * with their mean height. With `wantHit` it also lists the shadow texels' indices (`hit`; a camera maps them, view.ts
 * `texelsInFrame`).
 * `grid` is the sheet at its own resolution, rows top down, as `__paint.sheetRegion` reads it. A texel with coverage
 * 0 (the bare ground) receives no shadow unless `light.ground` is on (the light's `shadow.ground`), as the shading
 * pass draws it: the ground there is drawn unlit and unshadowed. It still blocks by its height. Without `coverage`
 * every texel receives. Self-contained (no imports), because the law runs its source in the page so the whole sheet
 * is not copied out to node.
 */
export function shadowOracle(
  grid: { height: ArrayLike<number>; coverage?: ArrayLike<number>; w: number; h: number },
  light: { dir?: number[]; at?: number[]; ground?: boolean },
  march: { steps: number; top: number; start: number },
  wantHit = false,
): { share: number; centroid: [number, number] | null; raised: [number, number] | null; raisedZ: number; hit?: number[] } {
  const w = grid.w;
  const h = grid.h;
  const side = Math.min(w, h);
  const sx = w / side;
  const sy = h / side;
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < w * h; k++) {
    const v = grid.height[k]!;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const mid = lo + (hi - lo) / 2;
  let rx = 0;
  let ry = 0;
  let rz = 0;
  let rn = 0;
  if (hi > lo)
    for (let ty = 0; ty < h; ty++)
      for (let tx = 0; tx < w; tx++)
        if (grid.height[ty * w + tx]! > mid) {
          rx += tx + 0.5;
          ry += ty + 0.5;
          rz += grid.height[ty * w + tx]!;
          rn++;
        }
  const heightAt = (qx: number, qy: number) => {
    const tx = Math.floor((qx / sx + 0.5) * w);
    const ty = Math.floor((0.5 - qy / sy) * h);
    return tx < 0 || ty < 0 || tx >= w || ty >= h ? NaN : grid.height[ty * w + tx]!;
  };
  const bulb = light.at ? [(light.at[0]! - 0.5) * sx, (0.5 - light.at[1]!) * sy, light.at[2]!] : null;
  const dir = light.dir ?? [0, 0, 1];
  const start = march.start / side;
  let hit = 0;
  let cx = 0;
  let cy = 0;
  const hits: number[] = [];
  for (let ty = 0; ty < h; ty++)
    for (let tx = 0; tx < w; tx++) {
      if (!light.ground && grid.coverage && !(grid.coverage[ty * w + tx]! > 0)) continue;
      const h0 = grid.height[ty * w + tx]!;
      const qx = ((tx + 0.5) / w - 0.5) * sx;
      const qy = (0.5 - (ty + 0.5) / h) * sy;
      const lx = bulb ? bulb[0]! - qx : dir[0]!;
      const ly = bulb ? bulb[1]! - qy : dir[1]!;
      const lz = bulb ? bulb[2]! - h0 : dir[2]!;
      const across = Math.hypot(lx, ly);
      if (across < 1e-5 || lz <= 0) continue;
      const rise = lz / across;
      const run = Math.min((march.top - h0) / rise, bulb ? across : 1e3);
      if (run <= start) continue;
      for (let k = 0; k < march.steps; k++) {
        const t = start + ((run - start) * k) / (march.steps - 1);
        const hh = heightAt(qx + (lx / across) * t, qy + (ly / across) * t);
        if (Number.isNaN(hh)) break;
        if (h0 + t * rise - hh < 0) {
          hit++;
          cx += tx + 0.5;
          cy += ty + 0.5;
          if (wantHit) hits.push(ty * w + tx);
          break;
        }
      }
    }
  return {
    share: hit / (w * h),
    centroid: hit ? [cx / hit / w, cy / hit / h] : null,
    raised: rn ? [rx / rn / w, ry / rn / h] : null,
    raisedZ: rn ? rz / rn : 0,
    ...(wantHit ? { hit: hits } : {}),
  };
}

/**
 * One test position of the shadow law: the mask, the share of the frame the sheet's height blocks (`predicted`: under
 * a camera, the frame's pixels that show a shadow texel, view.ts `texelsInFrame`; under ortho a texel is a pixel), the
 * raised region's centroid in px, and the unit screen direction away from the light there (px, y down; null when the
 * light gives none, a lamp straight above the raised centroid).
 */
export type ShadowFrame = { mask: ShadowMaskReading; predicted: number; raised: [number, number] | null; away: [number, number] | null };

/** The shadow law's reading: the sheet's height range, the two test positions, and the light's screen move between them (px, y down). */
export type ShadowReading = { range: number; frames: ShadowFrame[]; move: [number, number] };

/** The shadow law's verdict (header, shadow): the floor, then (a) and (b) at both test positions. */
export function shadowVerdict(r: ShadowReading, lim: { dark: number; shift: number; none: number; minRelief: number }): LawResult {
  const measured: Record<string, number> = { "shadow.heightRange": r.range };
  const shares = r.frames.map((f) => f.mask.share);
  const share = Math.max(...shares);
  measured["shadow.share"] = share;
  measured["shadow.depth"] = Math.min(...r.frames.map((f) => f.mask.depth));
  r.frames.forEach((f, k) => {
    measured[`shadow.share.${k}`] = f.mask.share;
    measured[`shadow.depth.${k}`] = f.mask.depth;
    measured[`shadow.predicted.${k}`] = f.predicted;
  });
  const pct = (v: number) => `${round(100 * v, 2)}%`;
  const darkens = `the light's shadow darkens ${pct(share)} of the frame by more than ${lim.dark}`;
  const fail = (why: string): LawResult => ({ status: "fail", line: `shadow FAIL (${why})`, measured });
  const partial = (why: string): LawResult => ({ status: "partial", line: `shadow PARTIAL (${why})`, measured });
  if (r.range <= lim.minRelief) {
    if (share >= lim.none) return fail(`the sheet is flat (height range ${round(r.range, 5)}, at or under ${lim.minRelief}), yet ${darkens}, at or over ${lim.none}: a shadow where nothing is raised`);
    return partial(`the sheet is flat (height range ${round(r.range, 5)}, at or under ${lim.minRelief}): nothing is raised to cast a shadow, so there is none to judge; ${darkens}, under ${lim.none}`);
  }
  const blocks = r.frames.map((f) => f.predicted >= lim.none);
  const blocked = r.frames.map((f) => pct(f.predicted)).join(" and ");
  if (!blocks.some(Boolean)) {
    if (share >= lim.none) return fail(`nothing on the sheet blocks the light (its height shades ${blocked} of the frame at the two test positions, under ${lim.none}), yet ${darkens}: a shadow where nothing is raised enough to cast one`);
    return partial(`nothing on the sheet blocks the light at either test position (its height shades ${blocked} of the frame, under ${lim.none}), so there is no shadow to judge; ${darkens}`);
  }
  if (!blocks.every(Boolean)) return partial(`the sheet's height blocks the light at test position ${blocks[0] ? 0 : 1} only (it shades ${blocked} of the frame), so the shadow's move cannot be read`);
  const problems: string[] = [];
  const unread: string[] = [];
  const sides: string[] = [];
  r.frames.forEach((f, k) => {
    if (f.mask.share < lim.none) {
      problems.push(`at test position ${k} the light casts no shadow: it darkens ${pct(f.mask.share)} of the frame by more than ${lim.dark} (its deepest darkening ${round(f.mask.depth, 3)}), where the sheet's height blocks it over ${pct(f.predicted)}`);
      return;
    }
    const c = f.mask.centroid;
    if (!c || !f.raised || !f.away) {
      unread.push(`at test position ${k} the light gives no direction away from it at the raised region, so the shadow's side cannot be read`);
      return;
    }
    const side = (c[0] - f.raised[0]) * f.away[0] + (c[1] - f.raised[1]) * f.away[1];
    measured[`shadow.side.${k}`] = side;
    sides.push(`${round(side, 1)}`);
    if (side <= 0) problems.push(`at test position ${k} the shadow's centroid sits ${round(-side, 1)} px toward the light from the raised region's centroid: it falls on the light's side, not the far side`);
  });
  const [c0, c1] = r.frames.map((f) => (f.mask.share >= lim.none ? f.mask.centroid : null));
  const ml = Math.hypot(r.move[0], r.move[1]);
  let moved = "";
  if (c0 && c1) {
    if (ml < 1e-9) unread.push("the light's test positions do not move it across the frame, so the shadow's move cannot be read");
    else {
      const shift = -((c1[0] - c0[0]) * r.move[0] + (c1[1] - c0[1]) * r.move[1]) / ml;
      measured["shadow.shift"] = shift;
      moved = `moves ${round(shift, 1)} px against the light's move`;
      if (shift < lim.shift) problems.push(`between the test positions the shadow's centroid moves ${round(shift, 1)} px against the light's move, under ${lim.shift}: it does not move the other way as the light moves`);
    }
  }
  if (problems.length) return fail(problems.join("; "));
  if (unread.length) return partial(unread.join("; "));
  // A pass needs both sides and the move read; a mask under relight.shadowNone has already failed above.
  if (sides.length < 2 || measured["shadow.shift"] === undefined) return partial("the shadow's side and its move could not both be read");
  const pass: LawResult = {
    status: "pass",
    line: `shadow pass (the shadow falls on the far side of the raised region (${sides.join(" and ")} px) and ${moved}; it covers ${shares.map(pct).join(" and ")} of the frame, its deepest darkening ${round(measured["shadow.depth"]!, 3)})`,
    measured,
  };
  return onlyMeasured("shadow", pass, r);
}

export async function shadow(c: Ctx): Promise<LawResult> {
  const i = shadowLight(c);
  if (i < 0) return { status: "partial", line: "shadow PARTIAL (no light casts a shadow: none has a shadow option, so there is no shadow to read)", measured: {} };
  const declared = c.lights[i]!.props.shadow;
  // The bare ground receives the shadow only with `shadow.ground` on (shade.ts PK_SHADOW_GROUND).
  const groundOn = (declared as { ground?: boolean }).ground === true;
  const cam = await lawCamera(c);
  if (cam.kind === "host") return hostVerdict("shadow", cam)!;
  const sheet = await c.h.hook<{ height: number[] }>("__paint.sheet()");
  const range = Math.max(...sheet.height) - Math.min(...sheet.height);
  const dark = c.th("relight.shadowDark");
  const frames: ShadowFrame[] = [];
  const at: number[][] = [];
  const dirs: number[][] = [];
  let size: [number, number] = [0, 0];
  let raisedPage: [number, number] | null = null;
  let raisedZ = 0;
  for (const step of [0, 1] as const) {
    await c.h.hook(`__paint.moveLight(${i}, ${step})`);
    const on = await shot(c);
    size = [on.w, on.h];
    await c.h.hook(`__paint.setLight(${i}, { shadow: null })`);
    const off = await shot(c);
    await c.h.hook(`__paint.setLight(${i}, { shadow: ${json(declared)} })`);
    const props = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props;
    // A key gives a direction (`dir`); a lamp a bulb (`at`).
    const dir = Array.isArray(props.dir) ? (props.dir as number[]) : null;
    const bulb = dir ? null : (props.at as number[]);
    if (dir) dirs.push(dir);
    else at.push(bulb!);
    // Under a camera the oracle also lists its shadow texels, which the camera maps into the frame (below).
    const persp = cam.kind !== "ortho";
    const geo = await c.h.hook<ShadowGeometry & { gw: number; gh: number }>(
      `(() => { const g = ${SHEET_READ}; return { ...(${shadowOracle.toString()})(g, ${json({ ...(dir ? { dir } : { at: bulb }), ground: groundOn })}, ${json(SHADOW_MARCH)}, ${persp}), gw: g.w, gh: g.h }; })()`,
    );
    // The oracle's points are page points (on the sheet). Ortho: a page point times the frame's size is its pixel, and
    // a texel is a pixel, so its share is the frame's. A camera (Task 23): the raised centroid goes through the camera
    // at the raised region's mean height (view.ts `pageToFrame`), the direction away from the light is the screen step
    // a move away from it across the plane at that height makes there (`frameStep`), and the predicted share is the
    // frame's pixels that show a shadow texel (`texelsInFrame`). A shadow texel the frame does not show makes the law
    // partial: what the march predicts for the frame is then not the whole shadow.
    const v: LawView = { camera: cam, w: on.w, h: on.h };
    let predicted = geo.share;
    if (persp) {
      const inFrame = texelsInFrame(v, geo.hit ?? [], geo.gw, geo.gh);
      if (inFrame.outside > 0) return { status: "partial", line: `shadow PARTIAL (at test position ${step} the sheet's height shades ${inFrame.outside} of its ${geo.hit!.length} shadow texels outside the frame the camera draws (${cameraWhy(cam)}), so the march cannot predict the shadow the frame shows)`, measured: {} };
      predicted = inFrame.share;
    }
    const raisedAt = geo.raised ? pageToFrame(v, geo.raised, geo.raisedZ) : null;
    const raised: [number, number] | null = raisedAt ? [raisedAt[0] * on.w, raisedAt[1] * on.h] : null;
    if (geo.raised) [raisedPage, raisedZ] = [geo.raised, geo.raisedZ];
    let away: [number, number] | null = null;
    if (cam.kind !== "ortho") {
      if (geo.raised) {
        const r = pageToSheet([geo.raised[0], geo.raised[1], 0], on.w / on.h);
        const foot = bulb ? pageToSheet([bulb[0]!, bulb[1]!, 0], on.w / on.h) : null;
        away = frameStep(v, geo.raised, dir ? [-dir[0]!, -dir[1]!] : [r[0] - foot![0], r[1] - foot![1]], geo.raisedZ);
      }
    } else if (dir) away = [-dir[0]!, dir[1]!];
    else if (raised) away = [raised[0] - bulb![0]! * on.w, raised[1] - bulb![1]! * on.h];
    const al = away ? Math.hypot(away[0], away[1]) : 0;
    frames.push({ mask: shadowMask(on, off, dark), predicted, raised, away: al > 1e-9 ? [away![0] / al, away![1] / al] : null });
  }
  let move: [number, number] = dirs.length === 2 ? [dirs[1]![0]! - dirs[0]![0]!, -(dirs[1]![1]! - dirs[0]![1]!)] : [(at[1]![0]! - at[0]![0]!) * size[0], (at[1]![1]! - at[0]![1]!) * size[1]];
  // A camera: the light's move as the screen step it makes at the raised centroid, from its move across the sheet (a
  // key's direction, or a lamp's foot); [0, 0] when there is no raised region to read it at.
  if (cam.kind !== "ortho") {
    const a = size[0] / size[1];
    const d = dirs.length === 2 ? [dirs[1]![0]! - dirs[0]![0]!, dirs[1]![1]! - dirs[0]![1]!] : (() => {
      const f0 = pageToSheet([at[0]![0]!, at[0]![1]!, 0], a);
      const f1 = pageToSheet([at[1]![0]!, at[1]![1]!, 0], a);
      return [f1[0] - f0[0], f1[1] - f0[1]];
    })();
    move = (raisedPage && frameStep({ camera: cam, w: size[0], h: size[1] }, raisedPage, [d[0]!, d[1]!], raisedZ)) || [0, 0];
  }
  return shadowVerdict({ range, frames, move }, { dark, shift: c.th("relight.shadowShift"), none: c.th("relight.shadowNone"), minRelief: c.th("relight.minRelief") });
}
