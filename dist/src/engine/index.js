// The engine's public entry, served to pages as `paint-kit` through an import map.
import { burn } from "./fields/burn.js";
import { ocean } from "./fields/ocean.js";
import { halftone } from "./fields/halftone.js";
import { reactionDiffusion } from "./fields/reaction-diffusion.js";
import { shape, sheet } from "./fields/shape.js";
import { text } from "./fields/text.js";
import { twill } from "./fields/twill.js";
import { wood } from "./fields/wood.js";
import { brushed } from "./fields/brushed.js";
import { plaster } from "./fields/plaster.js";
import { weave } from "./fields/weave.js";
import { pageEdges } from "./fields/page-edges.js";
import { water } from "./fields/water.js";
import { artistSky } from "./lights/artist-sky.js";
import { ambient, key } from "./lights/basic.js";
import { ember } from "./lights/ember.js";
import { glow } from "./lights/glow.js";
import { lamp } from "./lights/lamp.js";
import { sky } from "./lights/sky.js";
import { studio } from "./lights/studio.js";
import { sun } from "./lights/sun.js";
import { throughWater } from "./lights/through-water.js";
import { denim } from "./materials/denim.js";
import { film } from "./materials/film.js";
import { foil } from "./materials/foil.js";
import { glass } from "./materials/glass.js";
import { matte } from "./materials/matte.js";
import { paper } from "./materials/paper.js";
import { picture } from "./materials/picture.js";
import { sheen } from "./materials/sheen.js";
import { water as waterMaterial } from "./materials/water.js";
import { made } from "./kit.js";
export * from "./palette.js";
/** The twill weave as a GLSL chunk for a page's own shape field; see ./glsl/twill.ts. `fields.twill` builds from it. */
export { GLSL_TWILL, TWILL_RATIO } from "./glsl/twill.js";
/** The water surface and its optics as GLSL chunks; see ./glsl/water.ts. `fields.water` builds from them. */
export { GLSL_WATER, GLSL_WATER_OPTICS, GLSL_WATER_RAIN, GLSL_WATER_RING } from "./glsl/water.js";
/** Pure water's absorption per metre at the sRGB primaries (Pope and Fry 1997) and its oracle; see ./glsl/absorb.ts. */
export { WATER_ABSORB, WATER_ABSORB_MEAN, absorbCoefficients, absorbGoal, absorbTarget, absorbTransmit } from "./glsl/absorb.js";
/** Light that physics colours (a wavelength, a temperature) and its pull toward the page's ramp; see ./spectrum.ts. */
export { CIE_1931_2DEG, blackbodyXyz, pullToRamp, spectrumLut, wavelengthToLinear } from "./spectrum.js";
/** The spectrum and the pull as a GLSL chunk (`pk_spectrum`, `pk_pull`); see ./glsl/spectrum.ts. */
export { GLSL_SPECTRUM } from "./glsl/spectrum.js";
export { paint, prepare } from "./paint.js";
/** The sheet point under a canvas point (a press on slanted water); see ./camera.ts. */
export { canvasToSheet } from "./camera.js";
export { easeOfTau, pathAt } from "./pointer.js";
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
export { lampRingPoint, lampSheetPoint, pageToSheet, sheetToPage } from "./lights/lamp.js";
export { skyGather, skyRadiance } from "./lights/sky.js";
export { artistColours, artistGather, artistRadiance } from "./lights/artist-sky.js";
export { STUDIO_EDGE_DEG, STUDIO_PANELS, panelFrame, panelPixel, panelSolidAngle, studioColours, studioGather, studioRadiance } from "./lights/studio.js";
export { surroundAt, surroundOf } from "./lights/surround-twin.js";
export { SUN_DISC, SUN_DISC_GAIN, SUN_GLOW, glowPeak, skyData, sunDome } from "./lights/sun.js";
export { sunDiscPixel } from "./camera.js";
