// A law holds the page while it reads it (`PaintHook.hold`, harness.ts `OpenOpts.hold`). Bar 10's light follows the pointer, so
// before the hold one pointer event at page load eased the key back after the relief law moved it: relief read 0.0000 and failed.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { open } from "../../src/checks/frames.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import type { Target } from "../../src/checks/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
let foil: Target;
beforeAll(async () => {
  server = await serveRoot(ROOT);
  foil = resolveTarget(path.join(ROOT, "bars/10-foil-card"), { seeds: [1] }, server.url);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** One pointer event as the page finishes loading, as headless Chromium now and then sends by itself. */
const STRAY = 'addEventListener("load", () => setTimeout(() => dispatchEvent(new PointerEvent("pointermove", { clientX: 0, clientY: 0 })), 0));';

describe("a held page", () => {
  it.each([false, true])("a stray pointer event at load: relief on bar 10 with the hold %s", async (hold) => {
    const h = await open(foil, { seed: 1 }, { t: 2, hold, initScript: STRAY });
    try {
      const r = await checkScheme(foil, { seed: 1 }, "light", ["relief"], h);
      console.log(`hold ${hold}: ${r.status} ${r.measured["relief.diff"]}`);
      // Unheld, the page undoes the law's move: the row that shows the hold is what makes the next one pass.
      expect(r.status, r.line).toBe(hold ? "pass" : "fail");
    } finally {
      await h.close();
    }
  });

  it("the page's own set does nothing while held, the hook's does, and a release hands the page back", async () => {
    // Opened without the harness's pointer guard, so the page's handler runs and only `__paint.hold` stands in its way.
    const h = await open(foil, { seed: 1 }, { t: 2 });
    try {
      const dir = () => h.hook<number[]>("__paint.lights()[0].props.dir");
      const poke = async (x: number) => {
        await h.hook(`dispatchEvent(new PointerEvent("pointermove", { clientX: ${x}, clientY: 0 }))`);
        await h.page.waitForTimeout(1000);
      };
      await h.hook("__paint.hold(true)");
      await h.hook("__paint.moveLight(0, 1)");
      const moved = await dir();
      await poke(1);
      expect(await dir(), "the light stays where the hook put it").toEqual(moved);
      await h.hook("__paint.hold(false)");
      await poke(2);
      expect(await dir(), "released, the page drives its light again").not.toEqual(moved);
    } finally {
      await h.close();
    }
  });
});
