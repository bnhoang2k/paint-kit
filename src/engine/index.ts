// The engine's public entry, served to pages as `paint-kit` through an import map.
import { burn } from "./fields/burn.ts";
import { ocean } from "./fields/ocean.ts";
import { halftone } from "./fields/halftone.ts";
import { reactionDiffusion } from "./fields/reaction-diffusion.ts";
import { shape, sheet } from "./fields/shape.ts";
import { text } from "./fields/text.ts";
import { twill } from "./fields/twill.ts";
import { wood } from "./fields/wood.ts";
import { brushed } from "./fields/brushed.ts";
import { plaster } from "./fields/plaster.ts";
import { weave } from "./fields/weave.ts";
import { pageEdges } from "./fields/page-edges.ts";
import { water } from "./fields/water.ts";
import { artistSky } from "./lights/artist-sky.ts";
import { ambient, key } from "./lights/basic.ts";
import { ember } from "./lights/ember.ts";
import { glow } from "./lights/glow.ts";
import { lamp } from "./lights/lamp.ts";
import { sky } from "./lights/sky.ts";
import { studio } from "./lights/studio.ts";
import { sun } from "./lights/sun.ts";
import { throughWater } from "./lights/through-water.ts";
import { denim } from "./materials/denim.ts";
import { film } from "./materials/film.ts";
import { foil } from "./materials/foil.ts";
import { glass } from "./materials/glass.ts";
import { matte } from "./materials/matte.ts";
import { paper } from "./materials/paper.ts";
import { picture } from "./materials/picture.ts";
import { sheen } from "./materials/sheen.ts";
import { water as waterMaterial } from "./materials/water.ts";
import { made } from "./kit.ts";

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

// Later tasks add their fields, materials and lights to these objects. Each factory marks what it makes as the
// kit's (`made`, kit.ts), so `__paint.parts()` can tell a kit part from one the page wrote.
export const fields = {
  shape: made("fields.shape", shape),
  sheet: made("fields.sheet", sheet),
  text: made("fields.text", text),
  twill: made("fields.twill", twill),
  halftone: made("fields.halftone", halftone),
  reactionDiffusion: made("fields.reactionDiffusion", reactionDiffusion),
  water: made("fields.water", water),
  burn: made("fields.burn", burn),
  ocean: made("fields.ocean", ocean),
  wood: made("fields.wood", wood),
  brushed: made("fields.brushed", brushed),
  plaster: made("fields.plaster", plaster),
  weave: made("fields.weave", weave),
  pageEdges: made("fields.pageEdges", pageEdges),
};
export const materials = {
  matte: made("materials.matte", matte),
  paper: made("materials.paper", paper),
  denim: made("materials.denim", denim),
  sheen: made("materials.sheen", sheen),
  glass: made("materials.glass", glass),
  water: made("materials.water", waterMaterial),
  foil: made("materials.foil", foil),
  film: made("materials.film", film),
  picture, // marked on the resolved material inside picture(), not on the Promise
};
export const lights = {
  ambient: made("lights.ambient", ambient),
  key: made("lights.key", key),
  lamp: made("lights.lamp", lamp),
  glow: made("lights.glow", glow),
  throughWater: made("lights.throughWater", throughWater),
  ember: made("lights.ember", ember),
  sky: made("lights.sky", sky),
  artistSky: made("lights.artistSky", artistSky),
  sun: made("lights.sun", sun),
  studio: made("lights.studio", studio),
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
