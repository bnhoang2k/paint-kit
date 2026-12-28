// What a law reads a frame without: another term's light (ctx.ts `LAW_TERMS`), a light that is off (`litBehind`) and printed ink
// (laws/surface.ts). Each page is correct, and each got a wrong verdict before the rule was in one place.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import type { Law } from "../../src/engine/types.ts";
import { once } from "../once.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const read = async (page: string, query: string, only?: readonly Law[]) => {
  const t = resolveTarget(path.join(ROOT, "test/pages/law-terms", page), {}, server.url);
  const r = await checkScheme({ ...t, url: `${t.url}?${query}` }, { seed: 1 }, "light", only);
  console.log(`${page}?${query}: ${r.status} | ${r.line.slice(0, 400)}`);
  return r;
};

/** The lamp page with no haze, read once for both densities. */
const clearLamp = once(() => read("lamp.html", "sky", ["falloff"]));

describe("a law reads a correct page as correct", () => {
  it.each(["0.0008", "0.0025"])("falloff through haze of density %s reads the exponent it reads with none", async (haze) => {
    const clear = await clearLamp();
    const r = await read("lamp.html", `sky&haze=${haze}`, ["falloff"]);
    expect(r.status, r.line).toBe("pass");
    expect(r.measured["falloff.exponent"]).toBeCloseTo(clear.measured["falloff.exponent"]!, 2);
  });

  it("transmit does not judge a light behind that is off", async () => {
    const r = await read("glass.html", "", ["transmit"]);
    expect(r.status, r.line).toBe("pass");
  });

  it("printed ink on a matte material is not its gloss; a glossy one still has its lobe under print", async () => {
    // Without `only`, so the custom materials are probed.
    const matte = await read("ink.html", "mat=matte&ink");
    expect(matte.line).toContain("plaster (slot 0) has no specular lobe");
    expect(matte.measured["custom.implied"]).toBe(0);
    const gloss = await read("ink.html", "mat=gloss&ink");
    expect(gloss.measured["custom.implied"]).toBe(1);
  });
});
