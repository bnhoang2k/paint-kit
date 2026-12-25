# Baked detail under a camera (test/pages/mips)

Phase 4 Task 28 part D1. The scene the experiment EXP-001 measured (its report's "Fixed settings"), rebuilt on the
production engine with no experiment switches. Every value is cited; none was chosen from a reading.

- **Camera**: the sky page's (test/pages/sky/index.html `CAMERA`): eye [0, -0.72596, 0.13211], target 0, up +z, fovY 40.
  `camera=ortho` declares `{ kind: "ortho" }` instead (the mode-switch row).
- **Fields**: `fields.sheet({ warp: 0.35 })` (EXP-001's), then a shape on the right half (q.x > 0) writing height,
  direction and slot 1 from `twillRelief` and `twillDir` at 48 wales, 63 degrees: test/pages/cloth.html's twill.
- **Materials**: `materials.paper()` (slot 0), `materials.denim({ wear: 0.5 })` (slot 1): EXP-001's.
- **Lights**: the sky page's: key [-0.6, 0.55, 0.65] level 0.5 at 4500 K, ambient 0.15, sky level 0.95, zenith 1,
  horizon 0.5. `key=glint` moves the key to [0, 0.95, 0.3] (EXP-001's glint rig).
- **Tokens**: the sky page's, light and dark.

mips.test.ts reads only exact counts (`info().prep`), so the page sets no threshold. The camera moves in its rows are
the sky camera's eye shifted by up to 0.01 short-side units on x (builder: small moves that keep the same view; any
move would do, since a camera move must derive nothing).
