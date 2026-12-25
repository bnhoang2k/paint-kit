// A material the page writes itself (not from `materials.*`) is custom: the gate names it, and the relight check
// applies its laws to it (src/checks/relight.ts, header, "Custom materials"). The blind golden-sea page declared only
// relief in bar.json and on its own material, painted the sun's glitter on (it dims when the key moves, never moves),
// and passed. Its painted-on light in small is test/faults/relight-custom-glitter, which must now fail.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, gate, resolveTarget } from "../../src/checks/gate.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { lawLine, lawStatus } from "../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const relightOnly = CHECKS.filter((c) => c.name === "relight");
const run = (rel: string) => gate(path.join(ROOT, rel), { baseUrl: server.url }, relightOnly);
const show = (r: Awaited<ReturnType<typeof run>>) => r.lines.join("\n");

describe("custom materials", () => {
  it("the gate names a custom material beside the kit parts; a glossy one that declares only relief is held to highlight too, and an honest one passes it", async () => {
    const r = await run("test/pages/custom-material.html");
    expect(r.parts, show(r)).toBe("parts: from the kit fields.shape, lights.key, lights.ambient; custom material pewter (slot 0, declares relief)");
    expect(r.lines[0]).toBe(`note    ${r.parts}`);
    const relight = r.results[0]!;
    expect(relight.status, show(r)).toBe("pass");
    expect(relight.line).toMatch(/custom materials read \(pewter \(slot 0\) has a specular lobe .* so the highlight law applies to it; relight tests relief, highlight on them\)/);
    expect(lawStatus(relight, "highlight"), relight.line).toBe("pass");
    expect(relight.measured["custom.implied.light"]).toBe(1);
    expect(relight.measured["highlight.shift.slot0.light"]).toBeTypeOf("number");
  });

  it("a matte custom material has no lobe, so only its own laws are tested, and no highlight", async () => {
    const t = resolveTarget(path.join(ROOT, "test/pages/custom-material.html"), {}, server.url);
    const relight = await relightOnly[0]!.run({ ...t, url: `${t.url}?mat=matte` }, {});
    // Its relief reads under the floor on these small discs (mostly bare ground); this test is about which laws run.
    expect(relight.line).toMatch(/light: custom materials read \(plaster \(slot 0\) has no specular lobe; relight tests relief on them\); relief /);
    expect(relight.line).not.toMatch(/highlight/);
  });

  it("painted-on glitter on a custom material fails the highlight law it implies (the blind sea's fault)", async () => {
    const r = await run("test/faults/relight-custom-glitter/index.html");
    const relight = r.results[0]!;
    expect(relight.status, show(r)).toBe("fail");
    expect(relight.line).toMatch(/glitter \(slot 0\) has a specular lobe .* so the highlight law applies to it/);
    expect(lawStatus(relight, "highlight"), relight.line).toBe("fail");
    expect(r.parts).toMatch(/custom material glitter \(slot 0, declares relief\)/);
  });

  it("a custom material that declares no laws fails", async () => {
    const r = await run("test/faults/relight-custom-nolaws/index.html");
    const relight = r.results[0]!;
    expect(relight.status, show(r)).toBe("fail");
    expect(lawLine(relight, "custom")).toMatch(/custom materials FAIL \(plaster \(slot 0\) declares no laws: a material the page writes must name the laws it obeys/);
  });
});

// The owner's ruling (2026-11-25, "Test everyone"): the check tests bar.json's laws and every law a part declares, kit
// parts included, so a bar.json that leaves a law out cannot excuse a part from it.
describe("laws a part declares", () => {
  it("a kit material's highlight is tested though bar.json lists only relief, and its frozen highlight fails", async () => {
    const r = await run("test/faults/relight-bar-omits-law");
    const relight = r.results[0]!;
    expect(relight.status, show(r)).toBe("fail");
    expect(lawStatus(relight, "relief"), relight.line).toBe("pass");
    expect(lawStatus(relight, "highlight"), relight.line).toBe("fail");
    expect(lawLine(relight, "highlight")).toMatch(/the specular highlight's centroid moves/);
  });
});

// The owner's ruling (2026-11-25): the highlight law leaves printed ink out, as falloff does. Bar 10's light ink on its
// foil, in the dark scheme, was the brightest 1% of the foil and stood still, so the law read the text as painted-on light.
describe("the highlight law leaves printed ink out", () => {
  const highlightAt = (rel: string, scheme: "light" | "dark", seed = 1) =>
    checkScheme(resolveTarget(path.join(ROOT, rel), {}, server.url), { seed }, scheme, ["highlight"]);

  it("printed ink that moves with the key does not carry a painted-on spot past the brightest-1% shift", async () => {
    const p = await highlightAt("test/faults/relight-ink-follows-key", "dark");
    expect(p.status, p.line).toBe("fail");
    expect(p.line).toMatch(/the brightest 1% of lacquer \(slot 0\) moves -?[\d.]+ px along the light's motion, under 9/);
  });

  it("a frozen foil shine fails relight by the iridescence law, which reads the grating's shine", async () => {
    const t = resolveTarget(path.join(ROOT, "test/faults/relight-10-foil-frozen"), {}, server.url);
    const p = await checkScheme(t, { seed: 1 }, "dark", ["iridescence", "highlight"]);
    expect(p.status, p.line).toBe("fail");
    expect(lawStatus(p, "iridescence"), p.line).toBe("fail");
    expect(lawLine(p, "iridescence")).toMatch(/\(a\) moving key 0 between its test positions moves the foil's colour/);
    expect(p.line).toMatch(/highlight skip/);
  });
});

// The owner's ruling (2026-11-25): the highlight law reads a highlight the mirror direction places. A grating's shine
// is placed by its grooves (the grating equation), so on bar 10's sunburst foil it can move against the light (seed 2:
// -7.3 px) while the foil is right. The law leaves grooved grating pixels to the iridescence law.
describe("the highlight law leaves a grating's grooves to the iridescence law", () => {
  it.each([2, 3])("bar 10's foil at seed %i: highlight skips the grooved foil and iridescence passes, dark scheme", async (seed) => {
    const t = resolveTarget(path.join(ROOT, "bars/10-foil-card"), {}, server.url);
    const p = await checkScheme(t, { seed }, "dark", ["highlight", "iridescence"]);
    expect(p.status, p.line).toBe("pass");
    expect(p.line).toMatch(/highlight skip \(foil \(slot 2\) shows a grating's shine on every pixel/);
    expect(lawStatus(p, "iridescence"), p.line).toBe("pass");
  });
});
