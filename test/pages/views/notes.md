# views lab page: builder's values

This page tests the gate's views, not a look. Its day view is not a finished bar and is not held to a pass. No
value below was chosen or changed after a check read it. Do not copy them into a bar.

- Lamp (default view): bar 01's numbers, from `bars/01-lamp-on-paper/notes.md`.
- Day key direction `[-0.5, 0.6, 0.62]` (builder): a key from the upper left, higher than it is wide, a common
  desk-light angle, so the sheet's relief throws a short shade. Chosen before any reading.
- Day key level `0.7`, light paper and dark paper alike (builder): below a flat sheet's full level so the paper
  does not clip. Dark paper takes the same level: this page has no reason for a second number.
- Day ambient `0.5` (builder): a room light about as strong as the key, so the typed words stay readable by day.
- Screen text colour: bar 01's night rule (light text over the dark lamp page).

Readings are logged by `views.test.ts` and not asserted to pass. The day view may read failed in `text-contrast`
or `banding-grain` (the mud floor, the contrast floors); that is acceptable here, because the test asserts only
that each check ran in both views.

## Readings with these values (seed 1, not tuned)

- relight, day view: relief passes in both schemes (key moves the frame by 0.0136 light, 0.0242 dark).
- banding-grain, day view: passes (run 3 px light, 4 px dark; limit 6).
- text-contrast, day view: FAILS the mud floor (luminance range 0.0557 light, 0.0361 dark, floor 0.07). Text
  contrast itself reads 9.88 and 13.78 light, 8.99 and 10.68 dark. The day view of this page is therefore
  flat. That is accepted for a lab page; a real day view must be built from a reference, not copied from here.
