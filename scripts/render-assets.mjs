#!/usr/bin/env node
// Loupe — SVG-to-image rendering pipeline for README & docs diagrams.
//
//   node scripts/render-assets.mjs [svg-paths...] [--out-dir assets] [--theme monochrome|raw] [--scale 2] [--port 9344]
//
// Consumes SVG sources (default: assets/pipeline.svg, assets/example.svg),
// optionally restyles them into Loupe's Architectural Monochrome palette
// (Linear / Vercel Geist — zero purple/AI gradients), and renders crisp
// high-DPI PNGs via headless Chromium (scripts/cdp.mjs) with zero npm deps.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const cdpScript = join(here, 'cdp.mjs');
const usage = 'usage: render-assets.mjs [svg-paths...] [--out-dir assets] [--theme monochrome|raw] [--scale 2] [--port 9344]';
const args = process.argv.slice(2);
if (args.includes('--help')) {
    console.log(usage);
    process.exit(0);
}
const valueFlags = new Set(['--out-dir', '--theme', '--scale', '--port']);
const opt = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 ? (args[i + 1] ?? fallback) : fallback;
};
const outDir = resolve(opt('--out-dir', join(repoRoot, 'assets')));
const theme = opt('--theme', 'monochrome');
const scale = String(opt('--scale', '2'));
const port = String(opt('--port', '9344'));
const positional = args.filter((a, i) => !a.startsWith('--') && !valueFlags.has(args[i - 1] ?? ''));
const inputs = positional.length
    ? positional.map((p) => resolve(p))
    : [join(repoRoot, 'assets', 'pipeline.svg'), join(repoRoot, 'assets', 'example.svg')].filter(existsSync);
if (!inputs.length) {
    console.error('no SVG files found to render');
    process.exit(2);
}
/** Restyle legacy cyan-purple SVG tokens into Loupe's Architectural Monochrome palette. */
function applyMonochromeTheme(svg) {
    const replacements = [
        // Remove purple/cyan brand gradient → crisp monochrome silver-white
        [/stop-color="#22d3ee"/gi, 'stop-color="#ededef"'],
        [/stop-color="#a78bfa"/gi, 'stop-color="#9ca3af"'],
        // Replace cyan accent highlights with clean monochrome/emerald signals
        [/#67d4e6/gi, '#e6e6e6'],
        // Shift legacy blue-tinted dark surfaces to neutral Linear/Geist obsidian
        [/#0b0d12/gi, '#0a0b0d'],
        [/#11141b/gi, '#111215'],
        [/#1a1e28/gi, '#22242a'],
        [/#262b37/gi, '#26282e'],
        [/#5d6578/gi, '#6b707c'],
        [/#8b93a7/gi, '#9499a6'],
        [/#e6e8ee/gi, '#ededef'],
    ];
    let out = svg;
    for (const [re, val] of replacements)
        out = out.replace(re, val);
    return out;
}
function svgDimensions(svg) {
    const vb = /viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(svg);
    if (vb)
        return { w: Math.round(Number(vb[1])), h: Math.round(Number(vb[2])) };
    const w = /width=["']([\d.]+)/i.exec(svg);
    const h = /height=["']([\d.]+)/i.exec(svg);
    return { w: Math.round(Number(w?.[1] ?? 1280)), h: Math.round(Number(h?.[1] ?? 720)) };
}
// Uses its own browser so the project profile's page is unaffected.
const cdp = (...a) => execFileSync(process.execPath, [cdpScript, '--port', port, ...a], {
    encoding: 'utf8',
    env: { ...process.env, LOUPE_PAGE: '', LOUPE_VIEWPORT: '' },
});
const tmp = join(tmpdir(), `loupe-assets-${process.pid}`);
mkdirSync(tmp, { recursive: true });
mkdirSync(outDir, { recursive: true });
try {
    cdp('launch', 'about:blank', '--headless', '--scale', scale);
    for (const svgPath of inputs) {
        const raw = readFileSync(svgPath, 'utf8');
        const styled = theme === 'monochrome' ? applyMonochromeTheme(raw) : raw;
        const { w, h } = svgDimensions(styled);
        const name = basename(svgPath, '.svg');
        const htmlPath = join(tmp, `${name}.html`);
        const outPng = join(outDir, `${name}.png`);
        writeFileSync(htmlPath, `<!doctype html><html><head><meta charset="utf-8"><style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;background:#0a0b0d}svg{display:block;width:${w}px;height:${h}px}</style></head><body>${styled}</body></html>`);
        cdp('nav', pathToFileURL(htmlPath).href);
        cdp('shot', outPng, `${w}x${h}`);
        console.log(`RENDERED  ${outPng}  (${w}x${h} @${scale}x, theme=${theme})`);
    }
}
finally {
    try {
        cdp('close');
    }
    catch { }
    try {
        rmSync(tmp, { recursive: true, force: true });
    }
    catch { }
}
