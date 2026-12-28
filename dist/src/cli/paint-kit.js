#!/usr/bin/env node
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { PLAYWRIGHT_MISSING, PREVIEW_LINE, PREVIEW_VERDICT, closeBrowsers, glMode, parseGlMode, playwrightOrNull, setGlMode } from "../checks/harness.js";
import { UsageError, REPO_ROOT } from "../checks/root.js";
import { gate } from "../checks/gate.js";
import { exportSwatch, seedOf as exportSeedOf, sizeOf } from "../checks/export-write.js";
import { makeSheet } from "../checks/sheet.js";
import { init, nextSteps } from "./init.js";
const USAGE = `paint-kit: paint web surfaces in WebGL2.

usage: paint-kit <command>

Commands:
  init <folder>                   copy the built engine into <folder>/dist/src/engine (the folder your site
                                  serves at /) and print the next steps
  gate <bar-folder | page.html>   run every check on one bar or page (outside the kit: under an init folder)
  gate --all                      run every bars/* and controls/*
  gate ... --checks <name,name>   run only these checks: render, palette, banding-grain, still, hygiene,
                                  relight, detail, text-contrast, flash, parts, export
  gate ... --seeds <n,n>          run a bar at only these of its bar.json seeds (not with --all)
  gate ... --views <name,name>    run the per-view checks (relight, text-contrast, banding-grain) in only these
                                  bar.json views; "default" is the page's own query (not with --all)
  gate ... --schemes <light,dark> run relight and detail in only these colour schemes
  gate ... --laws <law,law>       run relight and detail on only these laws, in place of the page's declared ones
                                  A part run says what it left out; the page passes when every part passes
                                  (a part whose checks all skip the page says "nothing measured", exits 1 and leaves the rest as they are).
  gate ... --gl metal             PREVIEW: draw on the machine's GPU (ANGLE Metal), not SwiftShader. Faster, but
                                  the thresholds were measured on SwiftShader, so the verdict is "preview", never
                                  "passed", and the exit code is 2. PK_GL=metal does the same for scripts.
  sheet <bar-folder | page.html> --out <png> [--view <name>] [--gl metal]
                                  one image: seeds 1-3 x light/dark x detail 0, 0.5, 1 x two key lights;
                                  --view opens the page with that bar.json view's query;
                                  --gl metal draws on the GPU (a preview: its pixels differ from SwiftShader's)
  export <swatch-folder> --out <folder> [--size n] [--seed n]
                                  write the swatch as an unlit tileable picture set: <name>_color.jpg
                                  (or _color.png when swatch.json sets export.colorFormat "png"; JPEG quality 0.92, or swatch.json export.colorQuality),
                                  <name>_normal.png, <name>_rough.png and <name>.json (metres per tile);
                                  --size is the short side, 64 to 4096 (default 1024), the long side
                                  follows the view's aspect; --seed defaults to the swatch's first

Exit: 0 passed, 1 failed, partial or nothing measured, 2 usage or a preview run (--gl metal).
`;
function usage(msg) {
    if (msg)
        console.error(`paint-kit: ${msg}\n`);
    console.error(USAGE);
    process.exit(2);
}
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "init") {
    if (rest.length !== 1)
        usage("init takes one folder: the one your site serves at /");
    try {
        console.log(nextSteps(init(rest[0])));
    }
    catch (e) {
        if (e instanceof UsageError)
            usage(e.message);
        console.error(`paint-kit: ${e.message}`);
        process.exit(2);
    }
    process.exit(0);
}
/** `--name value` pairs and the other words of a command's arguments. A flag given twice or with no value is a usage error. */
function flagsOf(args, names) {
    const flags = {};
    const words = [];
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        const name = a.startsWith("--") ? a.slice(2) : null;
        if (name !== null && names.includes(name)) {
            const v = args[i + 1];
            if (v === undefined || v.startsWith("--"))
                usage(`--${name} needs a value`);
            if (name in flags)
                usage(`--${name} is given twice`);
            flags[name] = v;
            i++;
        }
        else
            words.push(a);
    }
    return { flags, words };
}
/** Applies `--gl` (else PK_GL) to the browsers this command launches. A bad name is a usage error. Returns the mode in force. */
function applyGl(flag) {
    try {
        setGlMode(parseGlMode(flag ?? process.env.PK_GL));
    }
    catch (e) {
        usage(e.message);
    }
    return glMode();
}
const listOf = (v) => v.split(",").map((x) => x.trim()).filter((x) => x !== "");
/** `--seeds 1,2` as numbers; anything that is not a whole number is a usage error. */
function seedsOf(v) {
    const seeds = listOf(v).map(Number);
    if (seeds.length === 0 || seeds.some((n) => !Number.isInteger(n)))
        usage(`--seeds takes whole numbers, such as --seeds 1,2; got "${v}"`);
    return seeds;
}
if (cmd === "gate") {
    const { flags, words } = flagsOf(rest, ["checks", "seeds", "views", "schemes", "laws", "gl"]);
    if (words.length !== 1)
        usage("gate takes one target or --all, then --checks, --seeds, --views, --schemes or --laws if you want a part");
    if (words[0] === "--all" && flags.seeds !== undefined)
        usage("--seeds picks among one bar's seeds, so it does not go with --all");
    if (words[0] === "--all" && flags.views !== undefined)
        usage("--views picks among one bar's views, so it does not go with --all");
    const opts = {
        ...(flags.checks !== undefined ? { checks: listOf(flags.checks) } : {}),
        ...(flags.seeds !== undefined ? { seeds: seedsOf(flags.seeds) } : {}),
        ...(flags.views !== undefined ? { views: listOf(flags.views) } : {}),
        ...(flags.schemes !== undefined ? { schemes: listOf(flags.schemes) } : {}),
        ...(flags.laws !== undefined ? { laws: listOf(flags.laws) } : {}),
    };
    const preview = applyGl(flags.gl) !== "swiftshader";
    if ((await playwrightOrNull()) === null) {
        console.error(PLAYWRIGHT_MISSING);
        process.exit(2);
    }
    const targets = [];
    if (words[0] === "--all") {
        for (const group of ["bars", "controls"]) {
            const dir = path.join(REPO_ROOT, group);
            if (!existsSync(dir))
                continue;
            for (const name of readdirSync(dir).sort()) {
                const d = path.join(dir, name);
                if (statSync(d).isDirectory() && existsSync(path.join(d, "index.html")))
                    targets.push(d);
            }
        }
        if (targets.length === 0) {
            console.error("nothing to gate: no bars/* or controls/* with an index.html");
            process.exit(1);
        }
    }
    else
        targets.push(words[0]);
    let code = 0;
    try {
        for (const t of targets) {
            const r = await gate(t, opts);
            if (targets.length > 1 || words[0] === "--all")
                console.log(`\n${path.relative(REPO_ROOT, t)}`);
            for (const l of r.lines)
                console.log(l);
            // A preview run ends with the word "preview" and exits 2, whatever its checks read, so nothing takes it for a pass.
            if (preview) {
                console.log(r.subset === null ? PREVIEW_VERDICT : `${PREVIEW_VERDICT}, as a part: ${r.subset}`);
                code = 2;
                continue;
            }
            console.log(r.subset === null ? r.verdict : `${r.verdict}, as a part: ${r.subset}. The page passes when every check passes at every seed.`);
            if (r.verdict !== "passed")
                code = 1;
        }
    }
    catch (e) {
        await closeBrowsers();
        if (e instanceof UsageError)
            usage(e.message);
        console.error(`paint-kit: ${e.message}`);
        process.exit(2);
    }
    await closeBrowsers();
    process.exit(code);
}
if (cmd === "sheet") {
    const { flags, words } = flagsOf(rest, ["out", "view", "gl"]);
    if (words.length !== 1 || flags.out === undefined)
        usage("sheet takes <target> --out <png>, --view <name> for a bar.json view, and --gl metal for a GPU preview");
    if (applyGl(flags.gl) !== "swiftshader")
        console.log(PREVIEW_LINE);
    if ((await playwrightOrNull()) === null) {
        console.error(PLAYWRIGHT_MISSING);
        process.exit(2);
    }
    try {
        const r = await makeSheet(words[0], flags.out, flags.view === undefined ? {} : { view: flags.view });
        console.log(`wrote ${flags.out}: ${r.cells} cells, ${r.width}x${r.height}`);
    }
    catch (e) {
        await closeBrowsers();
        if (e instanceof UsageError)
            usage(e.message);
        console.error(`paint-kit: ${e.message}`);
        process.exit(2);
    }
    await closeBrowsers();
    process.exit(0);
}
if (cmd === "export") {
    const { flags, words } = flagsOf(rest, ["out", "size", "seed"]);
    if (words.length !== 1 || flags.out === undefined)
        usage("export takes <swatch-folder> --out <folder>, and --size n or --seed n if you want");
    setGlMode("swiftshader"); // the shipped pictures are always SwiftShader's, whatever PK_GL says
    let size;
    let seed;
    try {
        if (flags.size !== undefined)
            size = sizeOf(flags.size);
        if (flags.seed !== undefined)
            seed = exportSeedOf(flags.seed);
    }
    catch (e) {
        usage(e.message);
    }
    if ((await playwrightOrNull()) === null) {
        console.error(PLAYWRIGHT_MISSING);
        process.exit(2);
    }
    try {
        const r = await exportSwatch(words[0], flags.out, { ...(size !== undefined ? { size } : {}), ...(seed !== undefined ? { seed } : {}) });
        for (const f of r.files)
            console.log(`wrote ${f}`);
    }
    catch (e) {
        await closeBrowsers();
        if (e instanceof UsageError)
            usage(e.message);
        console.error(`paint-kit: ${e.message}`);
        process.exit(1);
    }
    await closeBrowsers();
    process.exit(0);
}
usage(cmd === undefined ? undefined : `unknown or unimplemented command "${cmd}"`);
