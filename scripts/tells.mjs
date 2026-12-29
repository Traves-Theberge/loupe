#!/usr/bin/env node
// Loupe — the habits that make an interface look machine-made and busy. Read-only.
//
//   node scripts/tells.mjs [<run-dir> <screen-id>] [--viewport WxH] [--json out.json] [--port N] [--page TEXT]
//       Looks at the page as it is now for what can be measured:
//         caps            text set in capitals (T5)
//         mono            ordinary words in a monospace font (T12)
//         primaries       more than one filled main button in the same view or dialog (T3)
//         eyebrow         a small label sitting on top of a heading (X8)
//         numbering       "01", "02" as decoration (X8)
//         separator       words joined with · • or | (X8)
//         accent-border   a coloured stripe down the left side (X8)
//         gradient, glow, pulse, sparkles   decoration (X8)
//         nested-border   a bordered box inside a bordered box (X5)
//         hint            a second line of help on a field that isn't showing an error (X7)
//         nested-modal    a dialog open on top of a dialog (X12)
//       With a run folder it writes <run>/tells-<screen-id>.json. Each finding is
//       { kind, severity, rubric, selector, name, detail, count }: one per kind and look,
//       pointing at the first. They are candidates: a brand or design system that does one
//       of these on purpose wins. What needs a reader (needless words, badges on the
//       normal case, numbers nobody acts on) is in the craft-simplicity skill.
// Exit 0 whatever it finds; 1 on errors, 2 on usage.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PAGE_HELPERS, args, connect, emulate, helpOrUsage, jsonOut, main, requireNode22, settle, target, usageError, writeJson, } from './lib/cdp-connect.mjs';
import { findTells } from './lib/find-tells.mjs';
requireNode22();
const usage = 'usage: tells.mjs [<run-dir> <screen-id>] [--viewport WxH] [--json out.json]   [--port N] [--page TEXT]';
const a = args();
helpOrUsage(a, usage);
const tgt = target(a);
const viewport = a.flag('viewport', process.env.LOUPE_VIEWPORT ?? '');
const [dir, id] = a.argv.filter((x) => !x.endsWith('.json'));
const out = jsonOut(a) || (dir ? join(dir, `tells-${id}.json`) : '');
if (dir && !id)
    usageError(usage, 'a run folder needs a <screen-id>');
if (dir && !existsSync(dir))
    usageError(usage, `no run folder at ${dir}`);
await main(async () => {
    const conn = await connect(tgt);
    const emu = viewport ? await emulate(conn, viewport) : null;
    try {
        if (emu)
            await settle(conn, 150, 1000);
        const findings = await conn.evaluate(`(() => { ${PAGE_HELPERS} return (${findTells.toString()})() })()`);
        const result = {
            url: await conn.evaluate('location.href'),
            viewport: viewport || (await conn.evaluate('innerWidth + "x" + innerHeight')),
            findings,
            clean: !findings.length,
        };
        if (out)
            writeJson(out, result);
        console.log(JSON.stringify(result, null, 1));
    }
    finally {
        if (emu)
            await emu.release().catch(() => { });
        conn.close();
    }
});
