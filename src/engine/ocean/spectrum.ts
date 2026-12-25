// The sea's deep-water dispersion and wind (Phase 4 Task 36), which the analytic sea (ocean/analytic.ts) and the ocean
// law (src/checks/laws/ocean.ts) share.
//
// Source: J. Tessendorf, "Simulating Ocean Water", SIGGRAPH course notes (2001; text read from the 1999-2004 edition,
// jtessen.people.clemson.edu/reports/papers_files/coursenotes2004.pdf), section 4.2, eq. (31): deep-water dispersion
// w^2(k) = g k. g = 9.81 m/s^2 (the plan's `omega`).
//
// Phillips' spectrum (eq. 40), which the FFT grid drew its amplitudes from, was removed with that grid on 2026-12-03: no
// bar ran it. The analytic sea's amplitudes are its own steepness rule (ocean/analytic.ts header).

export const GRAVITY = 9.81;

export type Wind = { speed: number; heading: number };

/** Deep-water dispersion (eq. 31): the angular frequency, rad/s, of a wave vector k (rad/m). */
export function omega(k: [number, number]): number {
  return Math.sqrt(GRAVITY * Math.hypot(k[0], k[1]));
}
