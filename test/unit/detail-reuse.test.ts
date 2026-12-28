// The detail check's fresh-open rule (src/checks/detail.ts `readsDetailQuery`): a page whose own code reads `?detail=` is opened
// fresh at each dial level; every other page is opened once per scheme and its dial set in place.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DETAIL_QUERY, readsDetailQuery } from "../../src/checks/detail.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import type { Target } from "../../src/checks/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const at = (rel: string): Target => ({ url: "http://unused/", bar: null, control: false, file: path.join(ROOT, rel) });

describe("readsDetailQuery", () => {
  it("matches a page's own read of the detail query, in any quote", () => {
    for (const src of ['q.get("detail")', "q.get('detail')", "q.get( `detail` )"]) expect(DETAIL_QUERY.test(src), src).toBe(true);
    for (const src of ['q.get("seed")', "detail: 0.5", '__paint.setDetail(1)', 'get("detailScale")']) expect(DETAIL_QUERY.test(src), src).toBe(false);
  });
  it("names the pages that read it and no bar", () => {
    expect(readsDetailQuery(at("test/pages/ocean-analytic.html"))).toBe(true);
    expect(readsDetailQuery(resolveTarget(path.join(ROOT, "test/faults/sea-glint-fixed"), {}, "http://unused"))).toBe(true);
    expect(readsDetailQuery(resolveTarget(path.join(ROOT, "test/faults/ocean-analytic-flat"), {}, "http://unused"))).toBe(true);
    for (const bar of ["01-lamp-on-paper", "02-denim-zip", "03-halftone-resolve", "15-golden-sea"]) expect(readsDetailQuery(at(`bars/${bar}/index.html`)), bar).toBe(false);
  });
  it("is false for a target with no file", () => {
    expect(readsDetailQuery({ url: "http://unused/", bar: null, control: false })).toBe(false);
  });
});
