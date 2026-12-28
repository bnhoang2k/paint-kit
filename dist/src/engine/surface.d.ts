import type { Field, Light, PaintHost, TiltOptions } from "./types.ts";
/**
 * The surface's box on the page and its pointer events. `rect()` is the box in CSS px (client coordinates), read now;
 * `cssWidth()` its width in CSS px; `events` the target the engine pointer listens on (null: no pointer events);
 * `element` the element whose box it is, where it is one element's: a CSS turn on it turns the picture too.
 */
export type Surface = {
    rect(): DOMRect;
    cssWidth(): number;
    events: EventTarget | null;
    element?: HTMLElement;
};
/** The standalone surface: the canvas's client box, its `clientWidth`, and the window's pointer events (anywhere on the page). */
export declare function canvasSurface(canvas: HTMLCanvasElement): Surface;
/**
 * The host's surface: `host.surface()` (the view's placeholder box, read each time) and `host.pointerElement`. With no
 * `surface`, the box is the pointer element's own; with no pointer element, `events` is null. A host that gives
 * neither has no surface: null.
 */
export declare function hostSurface(host: PaintHost): Surface | null;
export declare const TEXT_NEEDS_SURFACE = "paint-kit: fields.text needs PaintHost.surface or PaintHost.pointerElement in host mode";
export declare const POINTER_LIGHT_NEEDS_ELEMENT = "paint-kit: a light that follows the pointer (a pointer hook or follow) needs PaintHost.pointerElement in host mode";
export declare const TILT_NEEDS_ELEMENT = "paint-kit: tilt.drive \"pointer\" needs PaintHost.pointerElement in host mode";
/** A light that reads the engine pointer: a `pointer` hook, or a `follow` (key, glow) that is not 0. */
export declare const followsPointer: (l: Light) => boolean;
/**
 * Host mode with no pointer events (`surface` null, or no `events`): a light that follows the pointer or a tilt driven
 * by it throws its named error, at `paint` and at every `set` that changes them. Standalone (`hosted` false) passes.
 */
export declare function checkPointerSurface(hosted: boolean, surface: Surface | null, lights: readonly Light[], tilt: TiltOptions | null): void;
/**
 * Host mode with no surface: a `fields.text` field (kind "ink") throws `TEXT_NEEDS_SURFACE`, at `paint` before any GL
 * object is made and at every `set` or `setField` before the painter takes the new fields, so a refused call leaves
 * the painter as it was. Standalone (`hosted` false) passes. The text field's own `init` keeps the same throw as a
 * backstop.
 */
export declare function checkFieldSurface(hosted: boolean, surface: Surface | null, fields: readonly Field[]): void;
