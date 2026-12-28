// What the render check says of the parts a page declares (src/checks/drawn.ts), from readings written by hand. The planted
// pages are in test/pages/checks-basic.test.ts (`UNSEEN`).
import { describe, expect, it } from "vitest";
import { neverDrawn, readDrawn, type Drawn } from "../../src/checks/drawn.ts";
import { text } from "../../src/engine/fields/text.ts";

const moment = (glass: boolean, words: boolean, inked = words): Drawn => ({
  materials: [{ id: "matte", drawn: true }, { id: "glass", drawn: glass }],
  texts: [{ selector: ".note", found: words, inked }],
  notFinite: 0,
});

describe("the parts a page declares and never draws", () => {
  it("names a material and a text field that no time shows", () => {
    expect(neverDrawn([moment(false, false), moment(false, false)])).toEqual(["material glass (slot 1) draws no pixel", "fields.text finds no words at .note"]);
  });

  it("names a text field that finds words and prints none of them, and leaves it alone when they print later", () => {
    expect(neverDrawn([moment(true, true, false)])).toEqual(["fields.text prints none of the words at .note"]);
    expect(neverDrawn([moment(true, true, false), moment(true, true)])).toEqual([]);
  });

  it("leaves alone a part that comes at one of the times read", () => {
    expect(neverDrawn([moment(true, true)])).toEqual([]);
    expect(neverDrawn([moment(false, true), moment(true, false)])).toEqual([]);
  });

  it("leaves alone a part another view shows, and names one that view alone declares", () => {
    const day: Drawn = { materials: [{ id: "matte", drawn: true }, { id: "glass", drawn: true }, { id: "foil", drawn: false }], texts: [], notFinite: 0 };
    expect(neverDrawn([moment(false, true), day])).toEqual(["material foil (slot 2) draws no pixel"]);
    // The same place in the list under another name is another part.
    expect(neverDrawn([moment(false, true), { ...day, materials: [day.materials[0]!, { id: "water", drawn: true }] }])).toEqual(["material glass (slot 1) draws no pixel"]);
  });

  it("a text field tells the check where it looks", () => {
    expect(text().report!(0, 0, { w: 0, h: 0 })).toEqual({ kind: "ink", selector: "[data-paint-ink]" });
    expect(text({ selector: ".note" }).report!(0, 0, { w: 0, h: 0 })).toEqual({ kind: "ink", selector: ".note" });
  });

  it("reads through the page's own hook", async () => {
    const asked: string[] = [];
    const reading = await readDrawn({ hook: async <T,>(js: string) => (asked.push(js), null as T) });
    expect(reading).toBeNull();
    expect(asked).toHaveLength(1);
  });
});
