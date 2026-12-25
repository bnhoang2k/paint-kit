// Named tokens (Phase 4 Task 1): `fromPage({ named })` resolves page tokens a light reads by key. The unit suite runs in
// node, so a small fake of the page stands in for the DOM: a custom property table, a colour-scheme switch and the
// computed colour of `var(--x)`.
import { afterEach, describe, expect, it, vi } from "vitest";
import { installHook, type EngineHandle } from "../../src/engine/hook.ts";
import { fromPage, namedColour, oklchToLinear, parseCssColor, type Vec3 } from "../../src/engine/palette.ts";

type Page = { props: Record<string, string>; dark: Record<string, string>; scheme: "light" | "dark"; schemeListeners: (() => void)[]; mutate: (() => void)[] };

function fakePage(props: Record<string, string>, dark: Record<string, string> = {}): Page {
  const page: Page = { props: { ...props }, dark: { ...dark }, scheme: "light", schemeListeners: [], mutate: [] };
  const value = (name: string) => (page.scheme === "dark" && page.dark[name] !== undefined ? page.dark[name]! : page.props[name] ?? "");
  vi.stubGlobal("document", {
    body: { localName: "body", appendChild: () => {} },
    documentElement: { localName: "html" },
    createElement: () => ({ style: { display: "", color: "" }, setAttribute() {}, remove() {} }),
  });
  vi.stubGlobal("CSS", { supports: () => true });
  vi.stubGlobal("matchMedia", () => ({
    addEventListener: (_: string, f: () => void) => page.schemeListeners.push(f),
    removeEventListener: (_: string, f: () => void) => page.schemeListeners.splice(page.schemeListeners.indexOf(f), 1),
  }));
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(f: () => void) {
        page.mutate.push(f);
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("getComputedStyle", (el: { style?: { color: string } }) => ({
    getPropertyValue: (n: string) => value(n),
    get color() {
      const m = /^var\((--[\w-]+)\)$/.exec(el.style!.color);
      return value(m![1]!);
    },
  }));
  return page;
}

const SKY = "rgb(10 20 200)";
const HORIZON = "rgb(250 180 40)";
const base = { "--ground": "rgb(250 250 250)", "--ink": "rgb(10 10 10)", "--accent": "rgb(200 40 40)", "--sky": SKY, "--horizon": HORIZON };
const close = (a: Vec3, b: Vec3) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));

afterEach(() => vi.unstubAllGlobals());

describe("fromPage named tokens", () => {
  it("returns Ramp.named with each key, as the browser resolves the token", () => {
    fakePage(base);
    const src = fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"], named: { sky: "--sky", horizonGlow: "var(--horizon)" } });
    const ramp = src.read();
    expect(Object.keys(ramp.named)).toEqual(["sky", "horizonGlow"]);
    close(ramp.named.sky!, parseCssColor(SKY));
    close(ramp.named.horizonGlow!, parseCssColor(HORIZON));
  });

  it("leaves Ramp.named empty with no named tokens, and the ramp's stops free of them", () => {
    fakePage(base);
    const plain = fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }).read();
    expect(plain.named).toEqual({});
    const withNamed = fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"], named: { sky: "--sky" } }).read();
    expect(withNamed.stops).toEqual(plain.stops);
  });

  it("does not count named tokens toward the 3 accents", () => {
    fakePage({ ...base, "--a2": "rgb(1 2 3)", "--a3": "rgb(4 5 6)" });
    expect(() => fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent", "--a2", "--a3"], named: { sky: "--sky", horizon: "--horizon" } }).read()).not.toThrow();
  });

  it("lists named tokens in `tokens`", () => {
    fakePage(base);
    const src = fromPage({ ground: "--ground", ink: "--ink", named: { sky: "--sky" } });
    expect(src.tokens?.named).toEqual({ sky: "--sky" });
    expect(fromPage({ ground: "--ground", ink: "--ink" }).tokens?.named).toBeUndefined();
  });

  it("rejects a key that is not a lower-camel name, and a value that is not a custom property", () => {
    fakePage(base);
    for (const key of ["Sky", "1sky", "sky-glow", "", "sky glow"]) {
      expect(() => fromPage({ ground: "--ground", ink: "--ink", named: { [key]: "--sky" } }), key).toThrow(/named key/);
    }
    expect(() => fromPage({ ground: "--ground", ink: "--ink", named: { sky: "blue" } })).toThrow(/custom property/);
  });

  it("throws, naming the token, when a named token is unset", () => {
    fakePage(base);
    expect(() => fromPage({ ground: "--ground", ink: "--ink", named: { sky: "--missing" } }).read()).toThrow(/--missing is not set/);
  });

  it("follows the colour scheme and a changed token: read again gives the new colour", () => {
    const page = fakePage(base, { "--sky": "rgb(200 200 10)" });
    const ramp = () => fromPage({ ground: "--ground", ink: "--ink", named: { sky: "--sky" } }).read();
    close(ramp().named.sky!, parseCssColor(SKY));
    page.scheme = "dark";
    close(ramp().named.sky!, parseCssColor("rgb(200 200 10)"));
    page.scheme = "light";
    page.props["--sky"] = "rgb(0 255 0)"; // what setPalette does to the root's style
    close(ramp().named.sky!, parseCssColor("rgb(0 255 0)"));
  });

  it("watch fires when only a named token changes or the scheme flips it, and stays silent when nothing resolved changed", () => {
    const page = fakePage(base);
    const src = fromPage({ ground: "--ground", ink: "--ink", named: { sky: "--sky" } });
    const onChange = vi.fn();
    const stop = src.watch(onChange);
    page.mutate.forEach((f) => f());
    expect(onChange).not.toHaveBeenCalled();
    page.props["--sky"] = "rgb(0 255 0)";
    page.mutate.forEach((f) => f());
    expect(onChange).toHaveBeenCalledTimes(1);
    page.scheme = "dark";
    page.dark["--sky"] = "rgb(5 5 5)";
    page.schemeListeners.forEach((f) => f());
    expect(onChange).toHaveBeenCalledTimes(2);
    stop();
  });
});

describe("__paint.tokens()", () => {
  it("lists the named tokens as well as ground, ink and accents, and omits named when there are none", () => {
    const g = globalThis as { window?: unknown };
    const had = "window" in g;
    const before = g.window;
    g.window = {};
    try {
      const withNamed = { ground: "--g", ink: "--i", accents: ["--a"], named: { sky: "--sky" } };
      const hook = installHook({ tokens: () => withNamed } as unknown as EngineHandle);
      expect(hook.tokens()).toEqual(withNamed);
      expect(hook.tokens()!.named).not.toBe(withNamed.named);
      const plain = installHook({ tokens: () => ({ ground: "--g", ink: "--i", accents: [] }) } as unknown as EngineHandle);
      expect(plain.tokens()).toEqual({ ground: "--g", ink: "--i", accents: [] });
    } finally {
      if (had) g.window = before;
      else delete g.window;
    }
  });
});

describe("namedColour", () => {
  const named = { sky: oklchToLinear(0.6, 0.1, 250) };

  it("returns a copy of the colour the page named", () => {
    const got = namedColour({ named }, "sky");
    expect(got).toEqual(named.sky);
    got[0] = 9;
    expect(named.sky[0]).not.toBe(9);
  });

  it("throws, naming the key and the keys the page gave, for a key it did not name", () => {
    expect(() => namedColour({ named }, "horizon")).toThrow(/paint-kit: .*"horizon".*sky/);
    expect(() => namedColour({ named: {} }, "sky")).toThrow(/"sky".*none/);
  });

  it("finds own keys only: a prototype member such as constructor or toString is not a named token", () => {
    for (const k of ["constructor", "toString", "hasOwnProperty", "valueOf"]) expect(() => namedColour({ named }, k)).toThrow(/paint-kit: .*no named token/);
  });
});
