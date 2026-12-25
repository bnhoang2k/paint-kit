import { picture } from "./materials/picture.ts";
export * from "./palette.ts";
/** The twill weave as a GLSL chunk for a page's own shape field; see ./glsl/twill.ts. `fields.twill` builds from it. */
export { GLSL_TWILL, TWILL_RATIO } from "./glsl/twill.ts";
/** The water surface and its optics as GLSL chunks; see ./glsl/water.ts. `fields.water` builds from them. */
export { GLSL_WATER, GLSL_WATER_OPTICS, GLSL_WATER_RAIN, GLSL_WATER_RING } from "./glsl/water.ts";
/** Pure water's absorption per metre at the sRGB primaries (Pope and Fry 1997) and its oracle; see ./glsl/absorb.ts. */
export { WATER_ABSORB, WATER_ABSORB_MEAN, absorbCoefficients, absorbGoal, absorbTarget, absorbTransmit } from "./glsl/absorb.ts";
/** Light that physics colours (a wavelength, a temperature) and its pull toward the page's ramp; see ./spectrum.ts. */
export { CIE_1931_2DEG, blackbodyXyz, pullToRamp, spectrumLut, wavelengthToLinear, type CmfRow, type PullTarget } from "./spectrum.ts";
/** The spectrum and the pull as a GLSL chunk (`pk_spectrum`, `pk_pull`); see ./glsl/spectrum.ts. */
export { GLSL_SPECTRUM } from "./glsl/spectrum.ts";
export { paint, prepare } from "./paint.ts";
/** The sheet point under a canvas point (a press on slanted water); see ./camera.ts. */
export { canvasToSheet } from "./camera.ts";
export type { WaterTouch } from "./fields/water.ts";
export type { PaintHook } from "./hook.ts";
export { easeOfTau, pathAt, type PointerOptions, type PointerStop } from "./pointer.ts";
export type { Motion } from "./loop.ts";
export type { Sheet } from "./sheet.ts";
export type { Target } from "./gl.ts";
export type * from "./types.ts";
export declare const fields: {
    shape: (opts: import("./fields/shape.ts").ShapeOptions) => import("./types.ts").Field;
    sheet: (opts: {
        warp: number;
    }) => import("./types.ts").Field;
    text: (opts?: import("./index.ts").TextOptions | undefined) => import("./types.ts").Field;
    twill: (opts: import("./index.ts").TwillOptions) => import("./types.ts").Field;
    halftone: (opts: import("./index.ts").HalftoneOptions) => import("./types.ts").Field;
    reactionDiffusion: (opts?: import("./index.ts").ReactionDiffusionOptions | undefined) => import("./types.ts").Field;
    water: (opts: import("./index.ts").WaterOptions) => import("./types.ts").Field;
    burn: (opts: import("./index.ts").BurnOptions) => import("./index.ts").BurnField;
    ocean: (opts: import("./index.ts").OceanOptions) => import("./types.ts").Field;
    wood: (opts: import("./index.ts").WoodOptions) => import("./types.ts").Field;
    brushed: (opts: import("./index.ts").BrushedOptions) => import("./types.ts").Field;
    plaster: (opts: import("./index.ts").PlasterOptions) => import("./types.ts").Field;
    weave: (opts: import("./index.ts").WeaveOptions) => import("./types.ts").Field;
    pageEdges: (opts: import("./index.ts").PageEdgesOptions) => import("./types.ts").Field;
};
export declare const materials: {
    matte: (opts?: import("./index.ts").MatteOptions | undefined) => import("./types.ts").Material;
    paper: (opts?: import("./index.ts").PaperOptions | undefined) => import("./types.ts").Material;
    denim: (opts?: import("./index.ts").DenimOptions | undefined) => import("./types.ts").Material;
    sheen: (opts: import("./index.ts").SheenOptions) => import("./types.ts").Material;
    glass: (opts: import("./index.ts").GlassOptions) => import("./types.ts").Material;
    water: (opts: import("./index.ts").WaterMaterialOptions) => import("./types.ts").Material;
    foil: (opts: import("./index.ts").FoilOptions) => import("./types.ts").Material;
    film: (opts: import("./index.ts").FilmOptions) => import("./types.ts").Material;
    picture: typeof picture;
};
export declare const lights: {
    ambient: (level: number) => import("./types.ts").Light;
    key: (opts: import("./lights/basic.ts").KeyOptions, declared?: import("./lights/basic.ts").KeyOptions | undefined) => import("./types.ts").Light;
    lamp: (opts: import("./index.ts").LampOptions, declared?: import("./index.ts").LampOptions | undefined) => import("./types.ts").Light;
    glow: (opts: import("./index.ts").GlowOptions, declared?: import("./index.ts").GlowOptions | undefined) => import("./types.ts").Light;
    throughWater: (light: import("./types.ts").Light, opts?: import("./index.ts").ThroughWaterOptions | undefined) => import("./types.ts").Light;
    ember: (opts: import("./index.ts").EmberOptions) => import("./types.ts").Light;
    sky: (opts: import("./index.ts").SkyOptions) => import("./types.ts").Light;
    artistSky: (options: import("./index.ts").ArtistSkyOptions) => import("./types.ts").Light;
    sun: (opts: import("./index.ts").SunOptions, declared?: import("./index.ts").SunOptions | undefined) => import("./types.ts").Light;
    studio: (opts: import("./index.ts").StudioOptions) => import("./types.ts").Light;
};
export { lampRingPoint, lampSheetPoint, pageToSheet, sheetToPage, type LampOptions } from "./lights/lamp.ts";
export type { GlowOptions } from "./lights/glow.ts";
export type { EmberOptions } from "./lights/ember.ts";
export { skyGather, skyRadiance, type SkyOptions } from "./lights/sky.ts";
export { artistColours, artistGather, artistRadiance, type ArtistColours, type ArtistSkyOptions, type Tone } from "./lights/artist-sky.ts";
export { STUDIO_EDGE_DEG, STUDIO_PANELS, panelFrame, panelPixel, panelSolidAngle, studioColours, studioGather, studioRadiance, type StudioOptions, type StudioPanel, type StudioRoom } from "./lights/studio.ts";
export { surroundAt, surroundOf, type SurroundInfo } from "./lights/surround-twin.ts";
export { SUN_DISC, SUN_DISC_GAIN, SUN_GLOW, glowPeak, skyData, sunDome, type SunOptions } from "./lights/sun.ts";
export { sunDiscPixel } from "./camera.ts";
export type { BurnField, BurnOptions } from "./fields/burn.ts";
export type { OceanOptions } from "./fields/ocean.ts";
export type { TextOptions } from "./fields/text.ts";
export type { PaperOptions } from "./materials/paper.ts";
export type { DenimOptions } from "./materials/denim.ts";
export type { SheenOptions } from "./materials/sheen.ts";
export type { FilmOptions } from "./materials/film.ts";
export type { FoilOptions } from "./materials/foil.ts";
export type { GlassOptions } from "./materials/glass.ts";
export type { ToneOptions } from "./materials/tone.ts";
export type { MatteOptions } from "./materials/matte.ts";
export type { TwillOptions } from "./fields/twill.ts";
export type { WoodOptions } from "./fields/wood.ts";
export type { BrushedOptions } from "./fields/brushed.ts";
export type { PlasterOptions } from "./fields/plaster.ts";
export type { WeaveOptions, WeaveSett, WeaveYarn, WeaveYarnName } from "./fields/weave.ts";
export type { PageEdgesOptions } from "./fields/page-edges.ts";
export type { HalftoneOptions } from "./fields/halftone.ts";
export type { ReactionDiffusionOptions } from "./fields/reaction-diffusion.ts";
export type { WaterOptions } from "./fields/water.ts";
export type { WaterMaterialOptions } from "./materials/water.ts";
export type { ThroughWaterOptions } from "./lights/through-water.ts";
