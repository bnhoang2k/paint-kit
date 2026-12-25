// The chip run draws on the machine's GPU only (vitest.chip.config.ts). The other way round from test/pages/setup-gl.ts,
// which refuses the GPU for every test that counts.
if (process.env.PK_GL !== "metal") throw new Error("the chip run draws on the graphics chip: start it with `pnpm test:chip`, which sets PK_GL=metal");
