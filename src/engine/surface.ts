// Where the surface is on the page (Phase 4 Task 19; spec behaviour 12, "Interface with stage-kit" row 11). Three parts
// read it: `fields.text` lays its ink out from the surface's box, the engine pointer maps pointer events to fractions of
// it, and `fields.halftone` sizes its cell from its CSS width. Standalone the surface is the canvas (`canvasSurface`):
// exactly the reads those parts made of the canvas before. In host mode the canvas is the host's whole window, so the
// host gives the surface's box and the element its pointer events come from (`hostSurface`); a host that gives neither
// has no surface, and the parts that need one stop with a named error.
import type { Field, Light, PaintHost, TiltOptions } from "./types.ts";

/**
 * The surface's box on the page and its pointer events. `rect()` is the box in CSS px (client coordinates), read now;
 * `cssWidth()` its width in CSS px; `events` the target the engine pointer listens on (null: no pointer events);
 * `element` the element whose box it is, where it is one element's: a CSS turn on it turns the picture too.
 */
export type Surface = { rect(): DOMRect; cssWidth(): number; events: EventTarget | null; element?: HTMLElement };

/** The standalone surface: the canvas's client box, its `clientWidth`, and the window's pointer events (anywhere on the page). */
export function canvasSurface(canvas: HTMLCanvasElement): Surface {
  return {
    rect: () => canvas.getBoundingClientRect(),
    cssWidth: () => canvas.clientWidth,
    events: window,
    element: canvas,
  };
}

/**
 * The host's surface: `host.surface()` (the view's placeholder box, read each time) and `host.pointerElement`. With no
 * `surface`, the box is the pointer element's own; with no pointer element, `events` is null. A host that gives
 * neither has no surface: null.
 */
export function hostSurface(host: PaintHost): Surface | null {
  const el = host.pointerElement ?? null;
  const box = host.surface ?? (el ? () => el.getBoundingClientRect() : null);
  if (!box) return null;
  return { rect: box, cssWidth: () => box().width, events: el, ...(el && !host.surface ? { element: el } : {}) };
}

export const TEXT_NEEDS_SURFACE = "paint-kit: fields.text needs PaintHost.surface or PaintHost.pointerElement in host mode";
export const POINTER_LIGHT_NEEDS_ELEMENT = "paint-kit: a light that follows the pointer (a pointer hook or follow) needs PaintHost.pointerElement in host mode";
export const TILT_NEEDS_ELEMENT = 'paint-kit: tilt.drive "pointer" needs PaintHost.pointerElement in host mode';

/** A light that reads the engine pointer: a `pointer` hook, or a `follow` (key, glow) that is not 0. */
export const followsPointer = (l: Light): boolean => l.pointer !== undefined || (typeof l.props["follow"] === "number" && l.props["follow"] !== 0);

/**
 * Host mode with no pointer events (`surface` null, or no `events`): a light that follows the pointer or a tilt driven
 * by it throws its named error, at `paint` and at every `set` that changes them. Standalone (`hosted` false) passes.
 */
export function checkPointerSurface(hosted: boolean, surface: Surface | null, lights: readonly Light[], tilt: TiltOptions | null): void {
  if (!hosted || surface?.events) return;
  if (lights.some(followsPointer)) throw new Error(POINTER_LIGHT_NEEDS_ELEMENT);
  if (tilt?.drive === "pointer") throw new Error(TILT_NEEDS_ELEMENT);
}

/**
 * Host mode with no surface: a `fields.text` field (kind "ink") throws `TEXT_NEEDS_SURFACE`, at `paint` before any GL
 * object is made and at every `set` or `setField` before the painter takes the new fields, so a refused call leaves
 * the painter as it was. Standalone (`hosted` false) passes. The text field's own `init` keeps the same throw as a
 * backstop.
 */
export function checkFieldSurface(hosted: boolean, surface: Surface | null, fields: readonly Field[]): void {
  if (hosted && !surface && fields.some((f) => f.kind === "ink")) throw new Error(TEXT_NEEDS_SURFACE);
}
