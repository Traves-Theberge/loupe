#!/usr/bin/env node
// Loupe — bundles browser TypeScript sources (src/web/) into assets/mcp-app.html and site/page.js.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const MCP_TEMPLATE = join(repoRoot, 'src', 'web', 'mcp-app.template.html');
const MCP_ENTRY = join(repoRoot, 'src', 'web', 'mcp-app.ts');
const MCP_OUT = join(repoRoot, 'assets', 'mcp-app.html');
const MCP_MARKER = '<!-- LOUPE_APP_SCRIPT -->';
const SITE_ENTRY = join(repoRoot, 'src', 'web', 'site-page.ts');
const SITE_OUT = join(repoRoot, 'site', 'page.js');
async function buildMcpApp() {
    if (!existsSync(MCP_TEMPLATE) || !existsSync(MCP_ENTRY))
        return;
    const result = await build({
        entryPoints: [MCP_ENTRY],
        bundle: true,
        platform: 'browser',
        format: 'iife',
        target: 'es2022',
        minify: true,
        write: false,
        charset: 'utf8',
        legalComments: 'none',
        logLevel: 'warning',
    });
    const js = (result.outputFiles[0]?.text ?? '').replace(/<\/script/gi, '<\\/script');
    const template = readFileSync(MCP_TEMPLATE, 'utf8');
    if (!template.includes(MCP_MARKER)) {
        throw new Error(`Missing ${MCP_MARKER} placeholder in ${MCP_TEMPLATE}`);
    }
    const html = template.replace(MCP_MARKER, () => `<script>\n${js}</script>`);
    writeFileSync(MCP_OUT, html, 'utf8');
}
async function buildSitePage() {
    if (!existsSync(SITE_ENTRY))
        return;
    await build({
        entryPoints: [SITE_ENTRY],
        bundle: true,
        platform: 'browser',
        format: 'iife',
        target: 'es2022',
        minify: true,
        outfile: SITE_OUT,
        charset: 'utf8',
        legalComments: 'none',
        logLevel: 'warning',
    });
}
await buildMcpApp();
await buildSitePage();
