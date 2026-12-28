// What a page's materials claim about themselves. A page is colour-led when EVERY material slot it has says so
// (`materials.matte({ colourLed })`, a stated reason): the detail check then reads its unlit colour picture, where its dial's
// structure is. The claim excuses it from no law. A page is plain paint when every slot is `materials.matte({ plain })`, which
// also implies colour-led: a swatch of it skips the relief law, and fails it when its slope is over the floor (laws/relief.ts `plainRelief`).
import type { PageHandle } from "./harness.ts";

/** The distinct colour-led reasons when every slot in `mats` is colour-led (at least one slot), else null. Pure, for unit tests. */
export function colourLedReasons(mats: readonly { colourLed?: unknown }[]): string[] | null {
  if (mats.length === 0) return null;
  if (!mats.every((m) => typeof m.colourLed === "string" && m.colourLed.trim().length > 0)) return null;
  return [...new Set(mats.map((m) => (m.colourLed as string).trim()))];
}

/** The page's colour-led reasons (`colourLedReasons` over `__paint.materials()`), or null for a page that is not colour-led. */
export async function colourLedOf(h: PageHandle): Promise<string[] | null> {
  return colourLedReasons(await h.hook<{ colourLed?: string }[]>("__paint.materials()"));
}

/** The distinct plain-paint reasons when every slot in `mats` is plain (at least one slot), else null. Pure, for unit tests. */
export function plainReasons(mats: readonly { plain?: unknown }[]): string[] | null {
  if (mats.length === 0) return null;
  if (!mats.every((m) => typeof m.plain === "string" && m.plain.trim().length > 0)) return null;
  return [...new Set(mats.map((m) => (m.plain as string).trim()))];
}

/** The page's plain-paint reasons (`plainReasons` over `__paint.materials()`), or null for a page that is not plain. */
export async function plainOf(h: PageHandle): Promise<string[] | null> {
  // A stub hook (a planted-fault page with no `materials`) is not a plain page.
  if ((await h.hook<string>("typeof __paint.materials")) !== "function") return null;
  return plainReasons(await h.hook<{ plain?: string }[]>("__paint.materials()"));
}
