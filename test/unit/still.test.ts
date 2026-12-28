// The two parts of a kit field's `still` (src/engine/fields/still.ts). What a page sees of them is in test/pages/lifecycle.test.ts.
import { describe, expect, it } from "vitest";
import { oncePerFrame, withStill } from "../../src/engine/fields/still.ts";
import type { FieldRuntime } from "../../src/engine/types.ts";

const runtime = (): FieldRuntime => ({ draw() {}, drawRest() {}, resize() {}, dispose() {} });

describe("a kit field's still", () => {
  it("speaks for its own draws only, and says no when it is asked for nobody's", () => {
    const rt = withStill(runtime(), () => true);
    expect(rt.still!(0)).toBe(true);
    expect({ ...rt, dispose() {} }.still!(0)).toBe(true);
    expect({ ...rt, draw() {} }.still!(0)).toBe(false);
    expect({ ...rt, drawRest() {} }.still!(0)).toBe(false);
    const { still } = rt;
    expect(still!(0)).toBe(false);
  });
  it("calls the page's function when it is asked, and the draws of that moment take the answer", () => {
    let n = 0;
    const f = oncePerFrame(() => ++n);
    expect(f.got(1), "nobody asked: each draw calls it").toBe(1);
    expect(f.got(1)).toBe(2);
    expect(f.ask(2)).toBe(3);
    expect([f.got(2), f.got(2)]).toEqual([3, 3]);
    expect(f.ask(2), "the same moment asked again").toBe(4);
    expect(f.got(2)).toBe(4);
    expect(f.got(3)).toBe(5);
  });
});
