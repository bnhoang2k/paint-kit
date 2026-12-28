import type { Material } from "../types.ts";
import { type ToneOptions } from "./tone.ts";
export type PaperOptions = ToneOptions & {
    /**
     * Why this sheet is colour-led: a sentence, as `materials.matte({ colourLed })`. Set it for a flat sheet of writing paper: its
     * lit fibre fills the detail check's reading by detail 0.5, so the check reads its unlit colour, where the dial still shows. It
     * excuses the sheet from no law. A blank or non-string reason throws. It changes no GLSL.
     */
    colourLed?: string;
    /** 0..1, how strongly the fibres tilt the light at detail 1 (default 1). */
    fibre?: number;
    /** 0..1, how much light the sheet lets through, which softens its shading round slopes (default 0.3). */
    translucency?: number;
    /** Read the sheet's param as scorch (fields.burn): above 0 the paper's lightness falls toward 0. Default false. */
    scorch?: boolean;
    /**
     * 0..1, the share of the light reaching the sheet's back (from a light with `behind: true`) the paper passes to the
     * viewer, before its tone, its thickness and its ink (default 0: none, and the paper compiles none of it).
     */
    transmit?: number;
    /**
     * 0..1, a clear varnish over the face: the share of its reflectance that mirrors a surround, blurred by a satin lobe
     * (default 0: none, and the paper compiles none of it). It reflects only under `lights.sky` or `lights.studio`.
     */
    varnish?: number;
};
/**
 * The varnish's head-on reflectance: an interface into index 1.5. Builder, with its reason: a clear overprint varnish is
 * an acrylic or UV-cured resin, whose indices sit near 1.5, and 1.5 is the kit's own clear dielectric (ink's binder,
 * shade.ts INK_F0, and materials.film's "dielectric" base). No varnish's own measured index was read.
 */
export declare const VARNISH_F0: number;
/**
 * The varnish's blur width, as a roughness (MatOut.blurRough, read by the blur's round lobe in place of rough). Builder,
 * with its reason, picked before any check or screenshot read it: a card's varnish is satin, not a mirror. Satin sits
 * between a semi-gloss and a matte finish, so its width is halfway between the kit's semi-gloss lobe (dried ink, rough
 * 0.5: printInk) and paper's matte one (rough 1: matBase): 0.75. Its lobe's exponent is 38, so the mirror ray spreads
 * with a sigma of 2 / sqrt(38) rad, about 19 degrees: a panel reflects as a soft glow that keeps its place, not a sharp
 * image.
 */
export declare const VARNISH_ROUGH = 0.75;
/**
 * The frost's spread for paper lit from behind, short-side units: about 2.4 px on a 600 px sheet. Builder value, picked
 * before any check read it: paper is a thin diffuser (about 0.1 mm), so light from its back spreads over about its
 * own thickness, far under a pixel at page scale; 0.004 is about the smallest spread the frost's taps show, so a light
 * behind with a sharp edge (a lamp's cone) reads softened through the fibres, never
 * as glass's wide frost (bar 06: about half a tile).
 */
export declare const PAPER_FROST = 0.004;
/**
 * The tiled export's fibres: the same three strand layers and pulp grain, built from `pkTileNoise` with whole counts per tile, moved by the export
 * check's shift like the fields (`uExportShift`). The live layers run at seeded angles, which cannot repeat, so these run along whole-number
 * directions (x, y and the diagonal) with `STRAND_ALONG` cells along each strand and `STRAND_ACROSS` across it per tile, the live page's 0.035 and
 * 0.21 cells per pixel on a 640 px sheet (22.4 and 134.4, rounded to whole counts); the pulp is 288 cells per tile (0.45 per pixel at 640). Builder
 * numbers with that reason; they change the picture's fibres only under the tiled export, and the live text above is untouched. They hold for
 * a tiled page with no `PaintOptions.metres`; a tiled page with `metres` takes its counts from its size (`STRANDS_METRIC_TILED`).
 */
export declare const STRAND_ALONG = 22;
export declare const STRAND_ACROSS = 134;
export declare const PULP_CELLS = 288;
/**
 * Paper's fibre on a sheet of real size (`PaintOptions.metres`, a swatch's `tile.metres`). The live text counts the strands and pulp
 * in sheet pixels (`side = min(uSheetSize)`), so on a swatch they would change physical size with every view, every detail-check close
 * view and every export `--size`. On a paint with `metres` they are counted in reference pixels of a fixed physical size instead:
 * `side` is the sheet's short side in mm (`uSheetMm`) x `PAPER_PX_PER_MM`. The rates per pixel (0.035 and 0.21 across a strand, 0.45
 * for the pulp) and the slope step (one pixel, `e`) are the live text's, so a metric sheet shows the same fibre per reference pixel as an
 * art page shows per sheet pixel.
 *
 * The scale is the art pages' own look at a stated reference: the art pages are judged at device ratio 1 (their notes: "960 x 600,
 * dpr 1"), where one sheet pixel is one CSS pixel, and CSS fixes the CSS pixel at 1/96 inch (CSS Values and Units Level 3,
 * "Absolute lengths": 1in = 96px). So an art page's fibre is drawn as if one sheet pixel were 25.4 / 96 = 0.2646 mm, and the metric
 * text keeps that: 96 / 25.4 = 3.7795 reference px per mm. Not a cited paper-fibre figure: a real fibre (tens of um wide) is under a
 * pixel at a swatch's shipped size, so drawn at its true size it would alias, not read as fibre.
 */
export declare const PAPER_PX_PER_MM: number;
export declare function paper(opts?: PaperOptions): Material;
