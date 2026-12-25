# kit-only lab page: builder's values

This page tests the `parts` check (Task 40, spec 39), not a look. It is a kit-only bar: every field, material
and light comes from a kit factory, and `bar.json` sets `kitOnly: true`. The two fault pages,
`test/faults/parts-custom-material/` and `test/faults/parts-spread-light/`, are copies that differ only in one
part. No value below was chosen or changed after a check read it. Do not copy them into a bar.

- Parts: `fields.sheet`, `materials.paper`, `lights.key`, `lights.ambient` (builder): the fewest kit parts that
  make a lit page with one law, so the check has one part of each kind (field, material, light) to judge.
- Sheet warp `0.4`, detail `0.6`, key direction `[-0.5, 0.6, 0.62]`, key level `0.7`, 5000 K, ambient `0.5`:
  the views page's day view (`test/pages/views/notes.md`), whose relief law read a pass in both schemes there.
  Reason: a key on paper that already holds relief, so this page declares a law it honestly holds.
- Tokens: the views page's ground, ink and accent, light and dark, for the same reason.
- Law `relief` (builder): the one law `materials.paper` declares, and the one the key lights.
- Seeds `1, 2, 3`: the seeds the light test pages use (`test/pages/halo`, `test/pages/camera-lamp`), and the
  seeds `test/pages/faults.test.ts` runs every fault folder at.
- No text: the page needs none, so `text-contrast` skips.

## Readings with these values (seed 1, not tuned)

- parts: pass, "every part is from the kit: fields.sheet, materials.paper, lights.key, lights.ambient".
- relight: relief passes in both schemes (moving key 0 changes the frame by 0.0136 light, 0.0244 dark).
- render: fails as a blank frame (luminance std 0.0175 under 0.024): the views page's day key and room light on
  a 0.4 warp leave little tone spread. Recorded, not tuned: the page tests `parts`, and is not held to a pass on
  every check. palette, still and hygiene pass.
- Not a kept page for any threshold: it renders near blank by design (it exists for the parts check), so it must never
  join `PAGES` in `scripts/measure.mjs`, where its blank frame would sit on the kept side of a threshold.
