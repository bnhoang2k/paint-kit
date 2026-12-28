import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadSwatch } from "../../src/swatch.ts";
import { tempFolder } from "../temp.ts";

const good = {
  id: "swatch-brick",
  name: "brick_red",
  reference: { shelfKey: "none", title: "Test patch" },
  palette: { ground: "--ground", ink: "--ink", accents: ["--accent"] },
  detail: 0.5,
  seeds: [1, 2, 3],
  laws: ["relief"],
  alive: { rests: "still" },
  beats: ["a patch"],
  tile: { metres: 0.5, repeat: true },
};

function dirOf(json: unknown): string {
  const dir = tempFolder("swatch");
  writeFileSync(path.join(dir, "swatch.json"), JSON.stringify(json));
  return dir;
}

describe("loadSwatch", () => {
  it("reads a valid file", () => {
    const s = loadSwatch(dirOf(good));
    expect(s.name).toBe("brick_red");
    expect(s.tile).toEqual({ metres: 0.5, repeat: true });
    // One default view for the checks and the export: with two, the relit page and the live one opened at different sizes.
    expect(s.view).toEqual({ width: 640, height: 640 });
    expect(loadSwatch(dirOf({ ...good, view: { width: 700, height: 700 } })).view).toEqual({ width: 700, height: 700 });
    expect(s.seeds).toEqual([1, 2, 3]);
  });
  it("rejects metres 0, naming tile.metres", () => {
    expect(() => loadSwatch(dirOf({ ...good, tile: { metres: 0, repeat: true } }))).toThrow(/tile\.metres/);
  });
  it("rejects negative metres, naming tile.metres", () => {
    expect(() => loadSwatch(dirOf({ ...good, tile: { metres: -1, repeat: true } }))).toThrow(/tile\.metres/);
  });
  it("rejects a missing repeat, naming tile.repeat", () => {
    expect(() => loadSwatch(dirOf({ ...good, tile: { metres: 0.5 } }))).toThrow(/tile\.repeat/);
  });
  it("rejects name Wood, naming name", () => {
    expect(() => loadSwatch(dirOf({ ...good, name: "Wood" }))).toThrow(/name/);
  });
  it("rejects a missing tile, naming tile", () => {
    const { tile: _t, ...rest } = good;
    expect(() => loadSwatch(dirOf(rest))).toThrow(/tile/);
  });
});
