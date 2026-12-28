import { round } from "../frames.js";
import { onlyMeasured } from "../measured.js";
import { srgbToOklab } from "../image.js";
import { json, MIN_SET_PX, restore, shot, turnOfTilt } from "./ctx.js";
import { chromaDistance, pointChromaShift } from "./sample.js";
import { SHEET_READ, texelOf } from "./surface.js";
import { clockChange, heldFlat, tiltShift } from "./tilt-clock.js";
/** Degrees per groove-direction bin of the iridescence law's groups: the spec's "same groove" is within 5 degrees. */
export const GROOVE_BIN = 5;
/** Degrees per normal bin (the normal's tilt about each sheet axis): the spec's "same normal" is within 2 degrees. */
export const NORMAL_BIN = 2;
/** Groove-share bin (the direction's length, the grating's share of the highlight): a graded groove is another groove. */
export const GROOVE_SHARE_BIN = 0.1;
/**
 * (b)'s grating bin: u = |X.(l + v)| in steps of 0.0025. The first order shows lambda = d u, so at the widest spacing
 * the spec allows (2.0 um, materials.foil FOIL_SPACING) one step moves it 2000 x 0.0025 = 5 nm, one step of the CIE
 * 1931 table (5 nm). Task 14 fix round 2: the plan's 2-degree normal bin was too coarse for a grating, as 2 degrees of
 * normal moves the first order about 50 nm.
 */
export const GRATING_U_BIN = 0.0025;
/**
 * (d): two groups' grooves are apart when their directions differ by at least this many degrees. Plan: the plan's
 * Task 14 sets 30 (the spec says only "different groove directions"). The comparison runs on the 5-degree bin
 * centres (GROOVE_BIN), so two pixels' true grooves at the cut differ by about 25 to 35 degrees; "at least" because on
 * bin centres "more than 30" would mean 35 or more, a boundary the plan never set.
 */
export const GROOVE_APART = 30;
/**
 * The fewest frame pixels a group needs to be judged in (b) and (d). Builder: 400 px puts at least about 200 in each
 * half (b) compares, so the film grain and the finish's grain (zero-mean, a few pixels across) average out of a half's
 * mean; a smaller group (a rim's slope ring, a corner) is left out of (b) and (d), never failed by them.
 */
export const GROOVE_MIN_PX = MIN_SET_PX;
/**
 * The iridescence law's foil texels and their groups. A texel is foil when its slot is in `slots` (a material that
 * declares the law), its coverage is at least `full` and it holds no ink (ink covers the foil: materials.foil). Its
 * group is its groove direction (the direction image's angle, 0..180 degrees, binned by `bin.groove`; a sheet with no
 * direction image runs every groove along +x at share 1, as the shade pass does), its groove share (the direction's
 * length, capped at 1, binned by `bin.share`; share 0 has no grooves and groove 0) and its normal's tilt about each
 * sheet axis (atan of the height's central-difference slope in short-side units, as the shade pass's normal, binned
 * by `bin.normal`). `grid` is the sheet at its own resolution, rows top down, as `__paint.sheetRegion` reads it.
 *
 * With `light` (`l` the unit direction to the key in the sheet's frame: x right, y up, z toward the viewer; the eye v
 * is +z; `turn`, the tilt's rotation as rows, `turnOfTilt`, turns the surface's normal and grooves, none the identity),
 * each texel also gets its grating bin for (b): from the grating equation for a
 * reflection grating, d (sin theta_i + sin theta_m) = m lambda (Stam, "Diffraction Shaders", GPU Gems chapter 8), the
 * two sines across the grooves are X.l and X.v, so the order m shows lambda = d |X.(l + v)| / m, and every point with
 * the same groove spacing and the same u = |X.(l + v)| shows the same wavelengths. X is the unit direction across the
 * grooves in the surface's tangent plane: the normal n from the height's central difference, the groove G from the
 * direction image laid into that plane (G - n (G.n), normalised), and X = n x G, n and G first turned by `turn` (the
 * card turned under a fixed eye and light). u is binned by `bin.u`. Written here
 * from the equation and the frame's own geometry, never from the engine's grating code: a bug in the engine must not
 * also live in its judge. Self-contained (no imports): the law runs its source in the page.
 */
export function foilTexels(grid, slots, full, bin, light) {
    const w = grid.w;
    const h = grid.h;
    const side = Math.min(w, h);
    const deg = 180 / Math.PI;
    const id = new Array(w * h).fill(-1);
    const uid = new Array(w * h).fill(-1);
    const groups = [];
    const ugroups = [];
    const keys = new Map();
    const ukeys = new Map();
    const at = (x, y) => grid.height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
    const grooveBins = Math.round(180 / bin.groove);
    // l + v with the eye at +z.
    const lv = light ? [light.l[0], light.l[1], light.l[2] + 1] : [0, 0, 0];
    const R = light?.turn ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const turned = (v) => R.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const k = y * w + x;
            if (!slots.includes(Math.round(grid.slot[k])) || !(grid.coverage[k] >= full) || grid.ink[k] > 0)
                continue;
            const d = grid.dir ? grid.dir[k] : [1, 0];
            const share = Math.round(Math.min(1, Math.hypot(d[0], d[1])) / bin.share);
            let a = (Math.atan2(d[1], d[0]) * deg) % 180;
            if (a < 0)
                a += 180;
            const groove = share > 0 ? Math.round(a / bin.groove) % grooveBins : 0;
            // Slopes in short-side units, x right and y up (rows run top down here, so up the sheet is the row above).
            const sx = (at(x + 1, y) - at(x - 1, y)) * side * 0.5;
            const sy = (at(x, y - 1) - at(x, y + 1)) * side * 0.5;
            const nx = Math.round((Math.atan(sx) * deg) / bin.normal);
            const ny = Math.round((Math.atan(sy) * deg) / bin.normal);
            const key = `${groove}|${share}|${nx}|${ny}`;
            let g = keys.get(key);
            if (g === undefined) {
                g = groups.length;
                keys.set(key, g);
                groups.push({ groove: groove * bin.groove, share: share * bin.share, normal: [nx * bin.normal, ny * bin.normal] });
            }
            id[k] = g;
            if (!light)
                continue;
            // The grating's u = |X.(l + v)| at this texel (see above); 0 where there are no grooves.
            let ub = 0;
            if (share > 0) {
                const nl = Math.hypot(sx, sy, 1);
                const n = turned([-sx / nl, -sy / nl, 1 / nl]);
                const gl = Math.hypot(d[0], d[1]);
                const G = turned([d[0] / gl, d[1] / gl, 0]);
                const gn = G[0] * n[0] + G[1] * n[1] + G[2] * n[2];
                const t = [G[0] - n[0] * gn, G[1] - n[1] * gn, G[2] - n[2] * gn];
                const tl = Math.hypot(t[0], t[1], t[2]);
                const along = [t[0] / tl, t[1] / tl, t[2] / tl];
                const X = [n[1] * along[2] - n[2] * along[1], n[2] * along[0] - n[0] * along[2], n[0] * along[1] - n[1] * along[0]];
                ub = Math.round(Math.abs(X[0] * lv[0] + X[1] * lv[1] + X[2] * lv[2]) / bin.u);
            }
            const ukey = `${groove}|${share}|${ub}`;
            let q = ukeys.get(ukey);
            if (q === undefined) {
                q = ugroups.length;
                ukeys.set(ukey, q);
                ugroups.push({ groove: groove * bin.groove, share: share * bin.share, u: ub * bin.u });
            }
            uid[k] = q;
        }
    return light ? { id, groups, uid, ugroups, w, h } : { id, groups, w, h };
}
/**
 * Each frame pixel's foil group (-1: not foil), frame pixels mapped to sheet texels as the highlight law maps them.
 * `ids` is the per-texel group list to map (`t.id` unless given: `t.uid` for (b)).
 */
export function pixelGroups(t, fw, fh, ids = t.id) {
    const out = new Int32Array(fw * fh);
    for (let p = 0; p < out.length; p++)
        out[p] = ids[texelOf(t, p, fw, fh)];
    return out;
}
/** The difference in degrees of two groove directions, which are lines (0 and 180 are one direction): 0..90. */
export const grooveApart = (a, b) => {
    const d = Math.abs(a - b) % 180;
    return Math.min(d, 180 - d);
};
export function groupColours(f, ids, count) {
    const n = new Float64Array(count);
    const xs = Array.from({ length: count }, () => new Float64Array(f.w));
    const ys = Array.from({ length: count }, () => new Float64Array(f.h));
    for (let p = 0; p < ids.length; p++) {
        const g = ids[p];
        if (g < 0)
            continue;
        n[g]++;
        xs[g][p % f.w]++;
        ys[g][Math.floor(p / f.w)]++;
    }
    // The median column and row: the first whose running count reaches half the group.
    const median = (hist, total) => {
        let seen = 0;
        for (let i = 0; i < hist.length; i++)
            if ((seen += hist[i]) >= total / 2)
                return i;
        return hist.length - 1;
    };
    const mx = Array.from(n, (total, g) => median(xs[g], total));
    const my = Array.from(n, (total, g) => median(ys[g], total));
    // Per group: sums of L, a, b and counts for the whole, and the halves left / right (x <= median or not) and top /
    // bottom (y <= median or not).
    const sum = new Float64Array(count * 5 * 4);
    for (let p = 0; p < ids.length; p++) {
        const g = ids[p];
        if (g < 0)
            continue;
        const lab = srgbToOklab(f.data[p * 4], f.data[p * 4 + 1], f.data[p * 4 + 2]);
        const x = p % f.w;
        const y = Math.floor(p / f.w);
        for (const part of [0, x <= mx[g] ? 1 : 2, y <= my[g] ? 3 : 4]) {
            const o = (g * 5 + part) * 4;
            sum[o] += lab[0];
            sum[o + 1] += lab[1];
            sum[o + 2] += lab[2];
            sum[o + 3]++;
        }
    }
    const meanOf = (g, part) => {
        const o = (g * 5 + part) * 4;
        const k = sum[o + 3];
        return k > 0 ? [sum[o] / k, sum[o + 1] / k, sum[o + 2] / k] : null;
    };
    const halfMin = GROOVE_MIN_PX / 4;
    return Array.from({ length: count }, (_, g) => {
        const splits = [];
        for (const [a, b] of [[1, 2], [3, 4]]) {
            const pa = meanOf(g, a);
            const pb = meanOf(g, b);
            if (pa && pb && sum[(g * 5 + a) * 4 + 3] >= halfMin && sum[(g * 5 + b) * 4 + 3] >= halfMin)
                splits.push(chromaDistance(pa, pb));
        }
        return { n: n[g], mean: meanOf(g, 0) ?? [0, 0, 0], spread: splits.length ? Math.max(...splits) : null };
    });
}
/** (b): the group that differs most within itself, of the groups of at least `GROOVE_MIN_PX` pixels; null when none can be read. */
export function grooveMatch(colours) {
    let best = null;
    colours.forEach((c, g) => {
        if (c.n < GROOVE_MIN_PX || c.spread === null)
            return;
        if (!best || c.spread > best.spread)
            best = { spread: c.spread, group: g };
    });
    return best;
}
/**
 * (d): the largest grooved group (share above 0) of at least `GROOVE_MIN_PX` pixels, and the largest grooved group of
 * that size with the same normal and groove share whose groove direction is at least `GROOVE_APART` degrees from it,
 * so only the groove differs between them; the chroma distance (`chromaDistance`) of their mean colours. Null when no such pair exists.
 */
export function grooveApartPair(groups, colours) {
    const order = groups
        .map((g, k) => ({ g, k, n: colours[k].n }))
        .filter((e) => e.g.share > 0 && e.n >= GROOVE_MIN_PX)
        .sort((p, q) => q.n - p.n || p.k - q.k);
    const first = order[0];
    if (!first)
        return null;
    const same = (p, q) => p.share === q.share && p.normal[0] === q.normal[0] && p.normal[1] === q.normal[1];
    const second = order.find((e) => e !== first && same(e.g, first.g) && grooveApart(e.g.groove, first.g.groove) >= GROOVE_APART - 1e-9);
    if (!second)
        return null;
    return { dist: chromaDistance(colours[first.k].mean, colours[second.k].mean), first: first.k, second: second.k, angle: grooveApart(first.g.groove, second.g.groove) };
}
/**
 * (e)'s span in u: two grating bins of one groove region must be at least this far apart to be compared. Task 14 fix
 * round 3: at the narrowest spacing the spec allows (1.0 um, materials.foil FOIL_SPACING) the first order moves
 * 1000 x 0.02 = 20 nm, four steps of the CIE 1931 table (5 nm): a shift a grating's colour shows.
 */
export const U_SPAN = 0.02;
/**
 * (e): in each groove region (groove bin and share above 0), the most-populated grating bin of at least
 * `GROOVE_MIN_PX` pixels, and the most-populated such bin at least `U_SPAN` from it in u; the chroma distance of their
 * mean colours. The smallest over the regions that have such a pair decides; null when no region spans `U_SPAN`
 * (a flat foil under a directional key has one u per groove, so there is nothing to compare).
 */
export function uSpread(ugroups, colours) {
    const regions = new Map();
    ugroups.forEach((g, k) => {
        if (g.share <= 0 || colours[k].n < GROOVE_MIN_PX)
            return;
        const key = `${g.groove}|${g.share}`;
        regions.set(key, [...(regions.get(key) ?? []), k]);
    });
    let worst = null;
    for (const ks of regions.values()) {
        const order = [...ks].sort((p, q) => colours[q].n - colours[p].n || p - q);
        const first = order[0];
        const second = order.find((k) => Math.abs(ugroups[k].u - ugroups[first].u) >= U_SPAN - 1e-9);
        if (second === undefined)
            continue;
        const dist = chromaDistance(colours[first].mean, colours[second].mean);
        if (!worst || dist < worst.dist)
            worst = { dist, du: Math.abs(ugroups[second].u - ugroups[first].u), groove: ugroups[first].groove };
    }
    return worst;
}
/** The line (e) gives when no groove spans `U_SPAN` in u: not read, the verdict comes from (a) to (d). */
export const E_NOT_READ = `(e) not read: no groove spans ${U_SPAN} in u`;
/** The colour law's five conditions as parts: failed with its problem, not read (partial; (e), which decides nothing, skip), or passed. */
export function colourParts(problems, unread) {
    return ["a", "b", "c", "d", "e"].flatMap((tag) => {
        const bad = problems.filter((p) => p.tag === tag);
        if (bad.length)
            return bad.map((p) => ({ tag, status: "fail", text: p.text }));
        return [unread[tag] ? { tag, status: tag === "e" ? "skip" : "partial", text: "not read" } : { tag, status: "pass", text: "holds" }];
    });
}
/**
 * The iridescence law's verdict (header, iridescence): (a) to (e) on the reading. A fail line lists only the
 * conditions that fail, each with its reading; (e) unread is said in a pass or partial line and decides nothing.
 */
export function iridescenceVerdict(r, lim, mover = "the key light") {
    const measured = { "iridescence.foil": r.foil };
    const partial = (why, parts = []) => ({ status: "partial", line: `iridescence PARTIAL (${why})`, measured, parts });
    if (r.foil === 0)
        return partial("no pixel on the frame is a fully covered, uninked texel of a material that declares the iridescence law, so there is no foil to read");
    measured["iridescence.light"] = r.light;
    if (r.tilt !== null)
        measured["iridescence.tilt"] = r.tilt;
    if (r.time !== null)
        measured["iridescence.time"] = r.time;
    measured["iridescence.still"] = r.still;
    if (r.match) {
        measured["iridescence.match"] = r.match.spread;
        measured["iridescence.match.groove"] = r.match.groove;
        measured["iridescence.match.px"] = r.match.n;
        measured["iridescence.match.u"] = r.match.u;
    }
    if (r.apart) {
        measured["iridescence.apart"] = r.apart.dist;
        measured["iridescence.apart.angle"] = r.apart.angle;
    }
    if (r.spread) {
        measured["iridescence.spread"] = r.spread.dist;
        measured["iridescence.spread.du"] = r.spread.du;
    }
    const problems = [];
    if (r.light <= lim.shift)
        problems.push({ tag: "a", text: `moving ${mover} between its test positions moves the foil's colour ${round(r.light, 4)} per point in OKLab chroma, at or under ${lim.shift}: its colour does not come from the light` });
    if (r.tilt !== null && r.tilt <= lim.shift)
        problems.push({ tag: "a", text: `tilting the surface by half its max moves the foil's colour ${round(r.tilt, 4)} per point in OKLab chroma, at or under ${lim.shift}: its colour does not come from the view` });
    if (r.time !== null && r.time >= lim.band)
        problems.push({ tag: "c", text: `with nothing moved (the surface still under ${round(100 * r.still, 1)}% of the foil), the foil changes ${round(r.time, 4)} (mean absolute 8-bit difference) from t to t + 1, at or over ${lim.band}: its colour moves with the clock` });
    if (r.match && r.match.spread >= lim.match)
        problems.push({ tag: "b", text: `foil of one groove (${r.match.groove} degrees), share and grating u (${round(r.match.u, 4)}) differs ${round(r.match.spread, 4)} in OKLab chroma between its halves, at or over ${lim.match}: under one key its colour is not a function of its groove and u` });
    if (r.apart && r.apart.dist <= lim.apart)
        problems.push({ tag: "d", text: `the two largest foil groups whose grooves run ${round(r.apart.angle, 1)} degrees apart (${r.apart.grooves[0]} and ${r.apart.grooves[1]}) differ ${round(r.apart.dist, 4)} in OKLab chroma, at or under ${lim.apart}: its colour ignores the groove direction` });
    if (r.spread && r.spread.dist <= lim.spread)
        problems.push({ tag: "e", text: `two grating bins of one groove (${r.spread.groove} degrees) ${round(r.spread.du, 4)} apart in u differ ${round(r.spread.dist, 4)} in OKLab chroma, at or under ${lim.spread}: its colour does not follow the grating's u across the surface` });
    const parts = colourParts(problems, { b: !r.match, c: r.time === null, d: !r.apart, e: !r.spread });
    if (problems.length)
        return { status: "fail", line: `iridescence FAIL (${problems.map((p) => `(${p.tag}) ${p.text}`).join("; ")})`, measured, parts };
    const eLine = r.spread ? `(e) two bins ${round(r.spread.du, 4)} apart in u differ ${round(r.spread.dist, 4)}` : E_NOT_READ;
    const tilt = r.tilt === null ? "the page does not tilt" : `tilting it ${round(r.tilt, 4)}`;
    const time = r.time === null ? "the surface moves with the clock" : `time ${round(r.time, 4)}`;
    const facts = `moving ${mover} moves the foil's colour ${round(r.light, 4)} per point, ${tilt}, ${time}; ${eLine}`;
    if (r.time === null)
        return partial(`${r.stillPx ? `only ${r.stillPx} foil px, under ${MIN_SET_PX}, keep their` : "no foil texel keeps its"} height, direction, coverage, slot and ink from t to t + 1: the surface moves with the clock, so (c) cannot be read; ${facts}`, parts);
    if (!r.match)
        return partial(`no foil group of one groove, share and grating u holds ${GROOVE_MIN_PX} pixels in two readable halves, so (b) cannot be read; ${facts}`, parts);
    if (!r.apart)
        return partial(`the foil has no two groups of at least ${GROOVE_MIN_PX} pixels, one normal and one groove share, whose grooves run ${GROOVE_APART} degrees or more apart, so (d) cannot be read; ${facts}`, parts);
    const pass = {
        status: "pass",
        line: `iridescence pass (${facts}; one groove's halves differ at most ${round(r.match.spread, 4)}, two grooves ${round(r.apart.angle, 1)} degrees apart ${round(r.apart.dist, 4)})`,
        measured,
        parts,
    };
    return onlyMeasured("iridescence", pass, r);
}
/** The iridescence law on the page's foil slots (header, iridescence). */
export async function iridescenceFoil(c, i, slots) {
    const bin = { groove: GROOVE_BIN, share: GROOVE_SHARE_BIN, normal: NORMAL_BIN, u: GRATING_U_BIN };
    const tex = await c.h.hookPacked(`(${foilTexels.toString()})(${SHEET_READ}, ${json(slots)}, ${c.th("relight.fullCoverage")}, ${json(bin)})`);
    return heldFlat(c, async (max) => {
        // (a) the light: the key between its test positions, every other light as declared, no tilt.
        await c.h.hook(`__paint.moveLight(${i}, 0)`);
        const a0 = await shot(c);
        const ids = pixelGroups(tex, a0.w, a0.h);
        const foil = (p) => ids[p] >= 0;
        let count = 0;
        for (let p = 0; p < ids.length; p++)
            if (ids[p] >= 0)
                count++;
        await c.h.hook(`__paint.moveLight(${i}, 1)`);
        const a1 = await shot(c);
        await restore(c);
        const tilt = await tiltShift(c, max, foil);
        const clock = await clockChange(c, tex, foil);
        // (b) and (d): under the key alone, at detail 0 (the film grain tilts the engine's normal at detail above 0 and is
        // not in the sheet's height, so the law's u could not see it). The sheet is read again there, with each foil
        // texel's grating bin u from the key's direction and the view as drawn.
        for (const j of c.lights.keys())
            if (j !== i)
                await c.h.hook(`__paint.setLight(${j}, { level: 0 })`);
        const detail = await c.h.hook("__paint.detail()");
        await c.h.hook("__paint.setDetail(0)");
        let m;
        let d;
        let e;
        let geo;
        let mColours;
        try {
            const dir = (await c.h.hook("__paint.lights()"))[i].props.dir;
            const dl = Math.hypot(dir[0], dir[1], dir[2]);
            const light = { l: [dir[0] / dl, dir[1] / dl, dir[2] / dl], turn: turnOfTilt(await c.h.hook("__paint.tilt()")) };
            const ubin = { groove: GROOVE_BIN, share: GROOVE_SHARE_BIN, normal: NORMAL_BIN, u: GRATING_U_BIN };
            geo = await c.h.hookPacked(`(${foilTexels.toString()})(${SHEET_READ}, ${json(slots)}, ${c.th("relight.fullCoverage")}, ${json(ubin)}, ${json(light)})`);
            const keyed = await shot(c);
            mColours = groupColours(keyed, pixelGroups(geo, keyed.w, keyed.h, geo.uid), geo.ugroups.length);
            m = grooveMatch(mColours);
            e = uSpread(geo.ugroups, mColours);
            const dColours = groupColours(keyed, pixelGroups(geo, keyed.w, keyed.h), geo.groups.length);
            d = grooveApartPair(geo.groups, dColours);
        }
        finally {
            await c.h.hook(`__paint.setDetail(${json(detail)})`);
        }
        return iridescenceVerdict({
            foil: count,
            light: pointChromaShift(a0, a1, foil),
            tilt,
            ...clock,
            match: m ? { spread: m.spread, groove: geo.ugroups[m.group].groove, u: geo.ugroups[m.group].u, n: mColours[m.group].n } : null,
            apart: d ? { dist: d.dist, grooves: [geo.groups[d.first].groove, geo.groups[d.second].groove], angle: d.angle } : null,
            spread: e,
        }, { shift: c.th("relight.iridescenceShift"), match: c.th("relight.iridescenceMatch"), apart: c.th("relight.iridescenceApart"), band: c.th("relight.ambientBand"), spread: c.th("relight.iridescenceSpread") }, `${c.lights[i].id} ${i}`);
    });
}
