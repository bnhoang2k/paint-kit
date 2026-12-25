import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadSwatch } from "../../src/swatch.ts";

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
  const dir = mkdtempSync(path.join(tmpdir(), "paint-kit-swatch-"));
  writeFileSync(path.join(dir, "swatch.json"), JSON.stringify(json));
  return dir;
}

describe("loadSwatch", () => {
  it("reads a valid file", () => {
    const s = loadSwatch(dirOf(good));
    expect(s.name).toBe("brick_red");
    expect(s.tile).toEqual({ metres: 0.5, repeat: true });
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
