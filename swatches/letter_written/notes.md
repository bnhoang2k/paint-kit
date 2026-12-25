# Notes: swatch letter_written

Reference: the letter that slides under the door in the stage-kit's second bar: one sheet of US letter paper (8.5 x 11 in = 215.9 x 279.4 mm, the
standard's own size), cream, with a slightly fibrous matte face. The look numbers (palette, detail) are the builder's own judgement against that
object; no photo was measured, so each is "builder" with its reason. This is the written face: eleven lines of hand-written text, indented closing line, on the same sheet as `letter_blank`.

## Copy or build

Build, from the stand-in this swatch replaces (the letter's baked picture, drawn with paint-kit by an earlier script): its ground, ink and
accent tones are the same colours written as oklch tokens, and its content and orientation are kept (top of the picture is the top of the sheet).
Its lamp and ambient light, and its baked light, are not copied: this swatch has one `lights.key` and the export holds no light. `materials.paper()`
declares `colourLed` (below). The swatch reads the swatch-scale floors (REFERENCE.md, "Swatch-scale limits"). `fields.sheet({ warp: 0 })` is a flat sheet: paper's own fibre is its only relief. `fields.text` writes ink only (height 0, coverage 1, slot none), so the words are ink, not relief: the page's own HTML text (`#hand`, `data-paint-ink`) is drawn at the browser's layout, in the page's `--ink` token. The text and layout (eleven lines, 4.6vw Snell Roundhand with the cursive fallback, line height 1.72, the left margin 11.5 percent, a rotation of -0.6 degrees, the closing line at 55 percent) are the stand-in's, copied as they were; the hand font is the stand-in's choice and falls back to the browser's cursive face where it is not installed.

## Numbers

| Number | Value | Source | Why |
|---|---|---|---|
| tile metres | 0.2159 (the short side, 8.5 in) | US letter, 8.5 x 11 in (215.9 x 279.4 mm); the stage-kit's sheet is 1 wide and 1.294 long, so 11 / 8.5 = 1.2941 | `metres` is the short side's length |
| repeat | false | the brief: a sheet does not tile | the export check skips its seam reading |
| view | 1024 x 1325 (aspect 1.29395, the sheet's 1.294 to within a pixel) | the controller's ruling: the shipped size, short side 1024 px (the export's default `--size`) | the check should judge what ships: the export check compares at the view's own size (its cap is on the short side, as `--size` counts it), so it reads the 1024 x 1325 pictures 1:1. Written before any read at this size: the hairline strokes become about twice as wide in pixels |
| metres (paint) | `metres: TILE.metres` | the kit's metric fibre (REFERENCE.md, `PaintOptions.metres`) | paper's fibre keeps its size in mm at every view and export size |
| key | dir (0.55, 0.3, 0.78), level 0.9 | builder, as pages | one side light |
| detail | 0.75 | builder: the stand-in's own 0.75 | fibres show at the dial without hiding the text |
| palette | ground oklch(0.944 0.023 87), ink oklch(0.303 0.055 274), accent oklch(0.47 0.062 47); no dark-scheme tokens (below) | the stand-in's three colours (rgb 243 236 220, 38 44 74, 120 80 60) converted to oklch; the dark scheme keeps them (below) | cream paper, blue-black ink |
| material | `materials.paper()` default (fibre 1, translucency 0.3) | builder | the sheet's fibre at the dial |
| text layout | left 11.5%, top 10%, right 9%, 4.6vw / 1.72, rotate -0.6deg, closing line at 55% | the stand-in's | copied: the same words in the same places |

## Dark scheme: the paper stays light

The page sets no dark-scheme tokens: in a dark colour scheme the ground, ink and accent keep their light-scheme values (the decision "paper stays light,
as a real sheet would"). A sheet of paper does not invert when the room or the screen around it goes dark, and the export ships the light scheme only.
Written before any reading in this scheme. So the dark-scheme readings are the light ones (see "Honest readings"), not a value tuned to a floor.

## Colour picture: PNG

`swatch.json` declares `export: { colorFormat: "png" }` (the decision "PNG colour picture only for a non-repeating sheet with text"), with the reason "a
sheet with hairline handwriting; JPEG blurs strokes at 1-2 px (measured: the JPEG encode alone reads worstTenthDE 2.016)". The export writes
`letter_written_color.png` and the sidecar says `color: "png"`. The blank face has no writing and stays JPEG.

## Detail scale

`tile.detailScaleMm` 0.59 = the paper pulp grain's period (size kind: a period; the pulp fills its cell). The page passes its size to paint
(`metres: TILE.metres`), so paper draws its fibre in mm, not in sheet pixels (REFERENCE.md, `PaintOptions.metres` and `materials.paper` "On a sheet of
real size"). The scale, chosen before any reading at it: the art pages' own look at a stated reference. Paper's fibre was judged on the art pages at
device ratio 1, where one sheet pixel is one CSS pixel, and CSS fixes the CSS pixel at 1/96 inch (CSS Values and Units Level 3, "Absolute lengths"), so
the metric fibre runs at 96 / 25.4 = 3.7795 reference px per mm (`PAPER_PX_PER_MM`). A cited paper-fibre figure was not used: a real fibre is tens of
micrometres wide, under a pixel at this sheet's shipped 0.21 mm per px, so it would alias. Paper draws the pulp at 0.45 cells per reference px
(`snoise(q * side * 0.45)`, a period of 2.22 reference px) and the strands at 0.21 across and 0.035 along (periods 4.76 and 28.6 reference px), so the pulp
is the finest structure the dial adds: 2.22 / 3.7795 = 0.588 mm, rounded to 0.59. On the shipped 1024 px short side (215.9 mm) it spans 2.8 px. The check
reads at 0.59 / 4 = 0.1475 mm per px: a 1464 x 1894 px sheet (under the 8192 cap). Written before the gate run. (Superseded: 0.96 at a 500 px view, and
0.47 at 1024 px with the fibre in sheet pixels; both measured the fibre in pixels of one view, so the close view drew a different fibre.)

## Colour-led (the decision "Colour-led paper", 2026-12-04)

`materials.paper({ colourLed: "a flat sheet of writing paper, judged by fibre and tone" })`. The claim is for the detail check
alone: read lit, the sheet's fibre fills the reading by detail 0.5 (0.6032 / 0.9673 / 0.9659 at detail 0 / 0.5 / 1, seed 1 light), so the
check reads its unlit colour, which still rises. The relief law holds the sheet like any other (2026-12-22): its rms slope is 0.193 at seed 1,
over `relight.minSwatchSlope` 0.011, at a sheet height of only 0.00051. At detail 0 the fibre is gone by design, and the law skips there. A colour-led
swatch with `tile.metres` must set `tile.detailScaleMm`, as above.

## What is lost in the export (paper's wrap)

Paper is a soft diffuser: its light wraps a little round slopes (`m.wrap` 0.2 + 0.5 x translucency 0.3 = 0.35). A picture set has nowhere to store that and
three.js's standard material does not wrap, so the round-trip compares against the reduced model (wrap zeroed), as the exported sheet will light. In the
stage-kit the sheet will read slightly harder-shaded than this page. Paper's transmit, varnish and scorch are not used.

## Concerns

Paper's fibre was counted in sheet pixels (`side = min(uSheetSize)`), so a picture exported at another `--size`, the detail check's close view and the
export check's pictures each drew a different fibre in mm. Closed for this swatch by the kit's metric fibre (above): the page passes `metres`, and the fibre
is the same in mm at every size. Ink's feather along the fibre (`printInk`, up to 2 texels) is still in sheet pixels; it is under a pixel's worth of
blur and not a fibre size.

## Honest readings against the floors

Seeds 1, 2 and 3 (Task 12 round 6), every check passes or skips at every seed. View 1024 x 1325, paper's fibre in mm (`metres`).
- render pass (std 0.1219 at seed 1, 0.1221 at seed 2), palette, banding-grain (grain std 0.01345 at seed 1), still, hygiene, flash, parts pass;
  relight pass (rms slope 0.19267; frame change 0.0240 at seed 3 dark, since 2026-12-22; before, a skip as colour-led).
- detail pass: close view 0.1475 mm per px (1464 x 1894 sheet, centre 1024 x 1325). Share at detail 0 / 0.5 / 1:
  seed 1 0.5375 / 0.5474 / 0.5744 (rise 0.0687), seed 2 0.4887 / 0.5000 / 0.5300 (rise 0.0845), seed 3 0.4922 / 0.5034 / 0.5335 (rise 0.0838);
  minimum 0.02. The coarse strand tone now stays at detail 0 on a sheet of real size and the dial adds only the fine pulp tone, so share(0) is above 0
  and the reading rises strictly. No check change and no flat-page rule were needed. Round 5 read 0.0000 at detail 0 and failed.
- export pass (PNG colour picture, see "Colour picture: PNG"): 1024 px pictures 1:1, keyDrift 0, relief pass, seams not read (repeat false).
  meanDE / worstTenthDE: seed 1 0.120 / 0.310, seed 2 0.119 / 0.310, seed 3 0.121 / 0.311 (limits 0.85 / 1.65). Round 5's JPEG read 0.357 / 1.822.
- text-contrast pass, light and dark read the same (the paper stays light): seed 1 7.10:1 and range 0.1084, seed 2 7.11:1 and 0.1113,
  seed 3 6.82:1 and 0.1240 (floors 4.5:1 and 0.07). Round 5's dark ground read range 0.0635 and failed.

## What reduced loses

The export is compared against the reduced model (`setReduced(true)`): paper's soft wrap (0.35) is zeroed, so the shipped sheet lights slightly harder
round its fibre than this page; on a flat sheet the fibre's slopes are tiny, so the difference is small (the blank face's round trip reads meanDE 0.167 at seed 1).

Under reduced motion the swatch loses nothing: it is still (the still check reads 0.000000 between frames 2 s apart).
