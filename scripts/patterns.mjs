#!/usr/bin/env node
// Loupe — learn how this repository writes UI, and find the examples to copy.
//
//   node scripts/patterns.mjs conventions [repo] [--json out.json]
//                                                           how UI code is written here
//   node scripts/patterns.mjs examples "<query>" [repo] [--n 5]
//                                                           the existing files most like <query>
//   node scripts/patterns.mjs history "<query>" [repo] [--n 5] [--json out.json]
//                                                           commits where that pattern changed over time
//
// conventions — styling (Tailwind / CSS modules / styled-components / Sass /
//   vanilla-extract / plain CSS), class helper (cn / clsx / classnames),
//   variant library (cva / tailwind-variants), component file naming and
//   export style, where tests and stories live, form and state libraries,
//   icon set — each with counts, so "how we do it here" is evidence.
// examples — ranks component files by how well their name, path and content
//   match the query (e.g. "dialog editor form", "settings row toggle"), boosted
//   by how often they're imported (shared building blocks first). Prints the
//   path, why it matched, its imports and its exported signature — enough to
//   copy the house pattern instead of inventing one.
// --json writes conventions to a file as UTF-8 (no shell redirect needed).
// Read-only apart from that file.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
const args = process.argv.slice(2);
const cmd = args[0];
const usage = 'usage: patterns.mjs conventions [repo] [--json out.json] | examples "<query>" [repo] [--n 5] | history "<query>" [repo] [--n 5] [--json out.json]';
if (cmd === '--help' || cmd === 'help') {
    console.log(usage);
    process.exit(0);
}
if (cmd !== 'conventions' && cmd !== 'examples' && cmd !== 'history') {
    console.error(cmd ? `unknown command "${cmd}"\n${usage}` : usage);
    process.exit(2);
}
const opt = (name, fallback) => args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback;
const positional = args
    .slice(1)
    .filter((a, i, all) => !a.startsWith('--') && !(all[i - 1] ?? '').startsWith('--'));
const query = cmd === 'conventions' ? '' : (positional[0] ?? '');
const root = resolve((cmd === 'conventions' ? positional[0] : positional[1]) ?? '.');
const n = Number(opt('n', 5));
const jsonOut = opt('json', null);
const SKIP = new Set([
    'node_modules',
    '.git',
    'dist',
    'build',
    '.next',
    '.nuxt',
    '.svelte-kit',
    '.output',
    'out',
    'coverage',
    '.turbo',
    '.cache',
    'vendor',
    '.loupe',
]);
const UI = /\.(tsx|jsx|vue|svelte|astro|component\.ts|component\.html|ts|js|html|css|scss)$/;
const files = [];
const walk = (d, depth) => {
    if (depth > 8 || files.length > 15000)
        return;
    let es;
    try {
        es = readdirSync(d, { withFileTypes: true });
    }
    catch {
        return;
    }
    for (const e of es) {
        if (e.name.startsWith('.') && e.name !== '.storybook')
            continue;
        const p = join(d, e.name);
        if (e.isDirectory()) {
            if (!SKIP.has(e.name))
                walk(p, depth + 1);
        }
        else if (UI.test(e.name)) {
            files.push(p);
        }
    }
};
walk(root, 0);
const rel = (p) => relative(root, p).replaceAll('\\', '/');
const cache = new Map();
const read = (p) => {
    if (!cache.has(p)) {
        try {
            cache.set(p, readFileSync(p, 'utf8'));
        }
        catch {
            cache.set(p, '');
        }
    }
    return cache.get(p) ?? '';
};
const components = files.filter((f) => /\.(tsx|jsx|vue|svelte|astro)$|\.component\.ts$/.test(f) && !/\.(test|spec|stories)\./.test(f));
const count = (re, list = components) => list.filter((f) => re.test(read(f))).length;
if (cmd === 'conventions') {
    const tsx = components.filter((f) => /\.(tsx|jsx)$/.test(f));
    const names = components.map((f) => basename(f).replace(/\.(tsx|jsx|vue|svelte|astro|component\.ts)$/, ''));
    const kebab = names.filter((x) => /^[a-z0-9]+(-[a-z0-9]+)+$/.test(x)).length;
    const pascal = names.filter((x) => /^[A-Z][A-Za-z0-9]+$/.test(x)).length;
    const docBlocks = count(/^\s*\/\*\*/m);
    const result = {
        root: root.replaceAll('\\', '/'),
        components: components.length,
        styling: {
            tailwind: count(/className=["'{`][^"'`]*\b(flex|grid|px-|py-|text-|bg-|rounded)/),
            cssModules: count(/from ['"][^'"]+\.module\.(css|scss)['"]/),
            styledComponents: count(/from ['"](styled-components|@emotion\/styled)['"]/),
            sass: files.filter((f) => /\.scss$/.test(f)).length,
            vanillaExtract: count(/\.css\.ts['"]/),
            inlineStyle: count(/style=\{\{/),
        },
        classHelper: {
            cn: count(/\bcn\(/),
            clsx: count(/\bclsx\(/),
            classnames: count(/classnames/),
        },
        variants: {
            cva: count(/\bcva\(/),
            tailwindVariants: count(/\btv\(/),
        },
        fileNaming: kebab >= pascal
            ? `kebab-case (${kebab} of ${names.length})`
            : `PascalCase (${pascal} of ${names.length})`,
        exports: {
            named: count(/^export (function|const) [A-Z]/m, tsx),
            default: count(/^export default/m, tsx),
        },
        tests: {
            colocated: files.filter((f) => /\.(test|spec)\.[tj]sx?$/.test(f) && !/__tests__|\/tests?\//.test(f)).length,
            separateFolder: files.filter((f) => /(__tests__|\/tests?\/).*\.(test|spec)\./.test(f)).length,
        },
        stories: files.filter((f) => /\.stories\./.test(f)).length,
        forms: {
            reactHookForm: count(/react-hook-form/),
            formik: count(/formik/),
            angularReactive: count(/FormGroup|FormControl/),
            handRolled: count(/useState\([^)]*\)[\s\S]{0,200}onChange/),
        },
        icons: {
            lucide: count(/lucide-react|lucide-vue|lucide-svelte|lucide-angular/),
            heroicons: count(/heroicons/),
            tabler: count(/tabler/),
            materialSymbols: count(/material-symbols|mat-icon/),
            radixIcons: count(/@radix-ui\/react-icons/),
        },
        primitives: {
            radix: count(/@radix-ui\//),
            headless: count(/@headlessui\//),
            ark: count(/@ark-ui\//),
            kobalte: count(/@kobalte\//),
            angularMaterial: count(/@angular\/material/),
            mui: count(/@mui\//),
        },
        comments: {
            docBlocks,
            share: `${Math.round((docBlocks / Math.max(1, components.length)) * 100)}% of components open with a doc comment`,
        },
    };
    const json = JSON.stringify(result, null, 2);
    if (jsonOut)
        writeFileSync(jsonOut, json);
    console.log(json);
}
else if (cmd === 'examples') {
    if (!query) {
        console.error('usage: patterns.mjs examples "<query>" [repo] [--n 5]');
        process.exit(2);
    }
    const terms = query
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 2);
    const importCount = new Map();
    for (const f of files) {
        for (const m of read(f).matchAll(/from ['"]([^'"]+)['"]/g)) {
            const k = basename(m[1]);
            importCount.set(k, (importCount.get(k) ?? 0) + 1);
        }
    }
    const scored = components
        .map((f) => {
        const name = rel(f).toLowerCase();
        const body = read(f).toLowerCase();
        let score = 0;
        const why = [];
        for (const t of terms) {
            if (basename(name).includes(t)) {
                score += 6;
                why.push(`name:${t}`);
            }
            else if (name.includes(t)) {
                score += 3;
                why.push(`path:${t}`);
            }
            const hits = body.split(t).length - 1;
            if (hits) {
                score += Math.min(4, Math.log2(hits + 1));
                if (!why.includes(`name:${t}`))
                    why.push(`${t}×${hits}`);
            }
        }
        const used = importCount.get(basename(f).replace(/\.[^.]+$/, '')) ?? 0;
        score += Math.min(4, Math.log2(used + 1));
        return { f, score, why, used };
    })
        .filter((x) => x.score > 3)
        .sort((a, b) => b.score - a.score)
        .slice(0, n);
    for (const x of scored) {
        const src = read(x.f);
        const imports = [...src.matchAll(/^import .* from ['"]([^'"]+)['"]/gm)].map((m) => m[1]).slice(0, 8);
        const sig = [...src.matchAll(/^export (?:default )?(?:function|const|class) [^\n{=]+/gm)]
            .map((m) => m[0].trim())
            .slice(0, 4);
        console.log(`\n${rel(x.f)}  — score ${x.score.toFixed(1)} · imported by ${x.used} · ${x.why.join(', ')}`);
        if (imports.length)
            console.log(`  imports: ${imports.join(', ')}`);
        for (const s of sig)
            console.log(`  ${s}`);
    }
    if (!scored.length)
        console.log(`no component matches "${query}" — try broader words`);
}
else {
    if (!query) {
        console.error('usage: patterns.mjs history "<query>" [repo] [--n 5]');
        process.exit(2);
    }
    const terms = query
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 2);
    const grep = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    let raw = '';
    try {
        raw = execFileSync('git', [
            '-C',
            root,
            'log',
            '--all',
            '--no-merges',
            '--date=short',
            '--format=@@%h|%ad|%s',
            '--name-only',
            '-G',
            grep,
            '-n',
            String(Math.max(20, n * 8)),
            '--',
            '.',
        ], { encoding: 'utf8', maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] });
    }
    catch {
        const out = { root: root.replaceAll('\\', '/'), query, commits: [], note: 'not a git repository, or git history is unavailable' };
        const json = JSON.stringify(out, null, 2);
        if (jsonOut)
            writeFileSync(jsonOut, json);
        console.log(json);
        process.exit(0);
    }
    const commits = [];
    let current = null;
    for (const line of raw.split(/\r?\n/)) {
        if (line.startsWith('@@')) {
            const [commit, date, ...subject] = line.slice(2).split('|');
            current = { commit, date, subject: subject.join('|'), files: [] };
            commits.push(current);
        }
        else if (current && line.trim() && UI.test(line.trim())) {
            current.files.push(line.trim().replaceAll('\\', '/'));
        }
    }
    const ranked = commits
        .map((c) => ({
        ...c,
        files: c.files.filter((f) => {
            const name = f.toLowerCase();
            return (!/\.(test|spec|stories)\./.test(name) &&
                !name.startsWith('node_modules/') &&
                !name.startsWith('scripts/') &&
                !name.startsWith('bench/') &&
                name !== 'assets/mcp-app.html' &&
                !name.startsWith('sidecars/'));
        }),
    }))
        .filter((c) => c.files.length && !/^copilot checkpoint:/i.test(c.subject))
        .slice(0, n);
    const out = {
        root: root.replaceAll('\\', '/'),
        query,
        terms,
        commits: ranked,
        note: ranked.length
            ? 'Open the newest matching source and at least one earlier implementation before changing the pattern.'
            : 'No historical implementation matched; use the current repo examples and official standards instead.',
    };
    const json = JSON.stringify(out, null, 2);
    if (jsonOut)
        writeFileSync(jsonOut, json);
    console.log(json);
}
