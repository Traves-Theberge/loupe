#!/usr/bin/env node
// Loupe — study UI references in depth, say where to look for them, and detect the project's
// design system / UI library docs.
//
//   node scripts/research.mjs <url...> [--pages 5] [--for "settings,pricing"] [--viewports 390x844,768x1024,1440x900] [--target all|responsive|sidebar|mobile|tablet|desktop] [--slugs a,b] [--dir .loupe/references] [--port N] [--json out.json]
//       Each address in turn, in Loupe's own browser: the whole page, not what shows first; its
//       header with every menu open; each section; the footer; its controls, at rest and pointed
//       at; and --pages more pages of the site, chosen by --for and by kind (product, pricing,
//       help, changelog, sign-up…). Writes study.json, index.html to look through, ref.json.
//   node scripts/research.mjs --where [need]
//       Where to look, by need: app, flows, navigation, components, forms, data, empty, landing…
//   node scripts/research.mjs --check [slug,…]
//       Is each reference studied, and was something learned from its parts? Exit 1 until it is.
//   node scripts/research.mjs --detect-stack [project-dir] [--json out.json]
//   node scripts/research.mjs --preset <inspector|settings|dashboard|forms|landing> [options]   # explicit fallback only
//   node scripts/research.mjs --list-presets
//
// Public pages only. It never signs in, sends a form or gives consent, and leaves alone what
// robots.txt or a check for people keeps to itself.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { picturesPage } from './lib/app-pictures.mjs';
import { readLaunched } from './lib/cdp-connect.mjs';
import { cdp, freePort } from './lib/quiet-tab.mjs';
import { missing, study, studied, studyOf } from './lib/study.mjs';
import { WHERE, whereText } from './lib/where.mjs';
import { packagesOf, quickFiles } from './lib/stack.mjs';
import { errorMessage } from './lib/types.mjs';
const TARGET_VIEWPORTS = {
    all: ['390x844', '768x1024', '1280x800', '1440x900'],
    responsive: ['390x844', '768x1024', '1440x900'],
    sidebar: ['420x900', '1440x900'],
    mobile: ['390x844'],
    tablet: ['768x1024'],
    desktop: ['1440x900'],
};
function hasDep(deps, re) {
    return Object.keys(deps).some((k) => re.test(k));
}
// Known UI libraries & design systems -> official documentation & token/theming references
const LIBRARY_DOCS = [
    {
        id: 'shadcn-ui',
        name: 'shadcn/ui',
        match: (deps, root) => existsSync(join(root, 'components.json')) ||
            (hasDep(deps, /^@radix-ui\//) && hasDep(deps, /^class-variance-authority$|^tailwind-merge$/)),
        docs: 'https://ui.shadcn.com/docs',
        theming: 'https://ui.shadcn.com/docs/theming',
        components: 'https://ui.shadcn.com/docs/components',
    },
    {
        id: 'radix-ui',
        name: 'Radix UI Primitives',
        match: (deps) => hasDep(deps, /^@radix-ui\/react-|^radix-ui$/),
        docs: 'https://www.radix-ui.com/primitives/docs/overview/introduction',
        theming: 'https://www.radix-ui.com/themes/docs/theme/overview',
    },
    {
        id: 'tailwindcss',
        name: 'Tailwind CSS',
        match: (deps) => hasDep(deps, /^tailwindcss$/),
        docs: 'https://tailwindcss.com/docs',
        theming: 'https://tailwindcss.com/docs/theme',
    },
    {
        id: 'mui',
        name: 'Material UI (MUI)',
        match: (deps) => hasDep(deps, /^@mui\/material$/),
        docs: 'https://mui.com/material-ui/getting-started/',
        theming: 'https://mui.com/material-ui/customization/theming/',
    },
    {
        id: 'angular-material',
        name: 'Angular Material',
        match: (deps) => hasDep(deps, /^@angular\/material$/),
        docs: 'https://material.angular.io/components/categories',
        theming: 'https://material.angular.io/guide/theming',
    },
    {
        id: 'chakra-ui',
        name: 'Chakra UI',
        match: (deps) => hasDep(deps, /^@chakra-ui\/react$/),
        docs: 'https://chakra-ui.com/docs/get-started/installation',
        theming: 'https://chakra-ui.com/docs/theming/overview',
    },
    {
        id: 'mantine',
        name: 'Mantine',
        match: (deps) => hasDep(deps, /^@mantine\/core$/),
        docs: 'https://mantine.dev/getting-started/',
        theming: 'https://mantine.dev/theming/theme-object/',
    },
    {
        id: 'antd',
        name: 'Ant Design',
        match: (deps) => hasDep(deps, /^antd$/),
        docs: 'https://ant.design/components/overview/',
        theming: 'https://ant.design/docs/react/customize-theme',
    },
    {
        id: 'headlessui',
        name: 'Headless UI',
        match: (deps) => hasDep(deps, /^@headlessui\//),
        docs: 'https://headlessui.com/',
    },
    {
        id: 'daisyui',
        name: 'daisyUI',
        match: (deps) => hasDep(deps, /^daisyui$/),
        docs: 'https://daisyui.com/components/',
        theming: 'https://daisyui.com/docs/themes/',
    },
    {
        id: 'vuetify',
        name: 'Vuetify',
        match: (deps) => hasDep(deps, /^vuetify$/),
        docs: 'https://vuetifyjs.com/en/components/all/',
        theming: 'https://vuetifyjs.com/en/features/theme/',
    },
    {
        id: 'polaris',
        name: 'Shopify Polaris',
        match: (deps) => hasDep(deps, /^@shopify\/polaris$/),
        docs: 'https://polaris.shopify.com/components',
        theming: 'https://polaris.shopify.com/tokens/color',
    },
    {
        id: 'carbon',
        name: 'IBM Carbon Design System',
        match: (deps) => hasDep(deps, /^@carbon\/react$|^@carbon\/styles$/),
        docs: 'https://carbondesignsystem.com/components/overview/',
        theming: 'https://carbondesignsystem.com/elements/color/tokens/',
    },
    {
        id: 'fluentui',
        name: 'Microsoft Fluent UI',
        match: (deps) => hasDep(deps, /^@fluentui\/react/),
        docs: 'https://react.fluentui.dev/',
        theming: 'https://fluent2.microsoft.design/design-tokens',
    },
    {
        id: 'prime',
        name: 'PrimeReact / PrimeNG / PrimeVue',
        match: (deps) => hasDep(deps, /^prime(react|ng|vue)$/),
        docs: 'https://primefaces.org/',
    },
    {
        id: 'ark-ui',
        name: 'Ark UI',
        match: (deps) => hasDep(deps, /^@ark-ui\//),
        docs: 'https://ark-ui.com/docs/overview/introduction',
    },
    {
        id: 'bootstrap',
        name: 'Bootstrap',
        match: (deps) => hasDep(deps, /^bootstrap$|^react-bootstrap$/),
        docs: 'https://getbootstrap.com/docs/',
    },
    {
        id: 'ionic',
        name: 'Ionic Framework',
        match: (deps) => hasDep(deps, /^@ionic\//),
        docs: 'https://ionicframework.com/docs/components',
        theming: 'https://ionicframework.com/docs/theming/basics',
    },
    {
        id: 'base-ui',
        name: 'Base UI',
        match: (deps) => hasDep(deps, /^@base-ui(-components)?\/react$/),
        docs: 'https://base-ui.com/react/overview/quick-start',
    },
    {
        id: 'react-aria',
        name: 'React Aria',
        match: (deps) => hasDep(deps, /^react-aria(-components)?$|^@react-aria\//),
        docs: 'https://react-aria.adobe.com/',
    },
    {
        id: 'heroui',
        name: 'HeroUI',
        match: (deps) => hasDep(deps, /^@heroui\/|^@nextui-org\//),
        docs: 'https://www.heroui.com/docs',
    },
    {
        id: 'primer',
        name: 'GitHub Primer',
        match: (deps) => hasDep(deps, /^@primer\//),
        docs: 'https://primer.style',
    },
    {
        id: 'nuxt-ui',
        name: 'Nuxt UI',
        match: (deps) => hasDep(deps, /^@nuxt\/ui$/),
        docs: 'https://ui.nuxt.com/docs',
    },
    {
        id: 'reka-ui',
        name: 'Reka UI',
        match: (deps) => hasDep(deps, /^reka-ui$|^radix-vue$/),
        docs: 'https://reka-ui.com/docs/overview/introduction',
    },
    {
        id: 'element-plus',
        name: 'Element Plus',
        match: (deps) => hasDep(deps, /^element-plus$/),
        docs: 'https://element-plus.org/en-US/component/overview.html',
    },
    {
        id: 'quasar',
        name: 'Quasar',
        match: (deps) => hasDep(deps, /^quasar$/),
        docs: 'https://quasar.dev/components',
    },
    {
        id: 'bits-ui',
        name: 'Bits UI',
        match: (deps) => hasDep(deps, /^bits-ui$/),
        docs: 'https://bits-ui.com/docs',
    },
    {
        id: 'kobalte',
        name: 'Kobalte',
        match: (deps) => hasDep(deps, /^@kobalte\//),
        docs: 'https://kobalte.dev/docs/core/overview/introduction',
    },
    {
        id: 'ng-zorro',
        name: 'NG-ZORRO',
        match: (deps) => hasDep(deps, /^ng-zorro-antd$/),
        docs: 'https://ng.ant.design/components/overview/en',
    },
    {
        id: 'taiga-ui',
        name: 'Taiga UI',
        match: (deps) => hasDep(deps, /^@taiga-ui\//),
        docs: 'https://taiga-ui.dev',
    },
    {
        id: 'spartan',
        name: 'Spartan UI',
        match: (deps) => hasDep(deps, /^@spartan-ng\//),
        docs: 'https://spartan.ng/documentation/introduction',
    },
    {
        id: 'web-awesome',
        name: 'Web Awesome / Shoelace',
        match: (deps) => hasDep(deps, /^@awesome\.me\/webawesome$|^@shoelace-style\/shoelace$/),
        docs: 'https://webawesome.com/docs/',
    },
    {
        id: 'material-web',
        name: 'Material Web',
        match: (deps) => hasDep(deps, /^@material\/web$/),
        docs: 'https://material-web.dev',
    },
    {
        id: 'unocss',
        name: 'UnoCSS',
        match: (deps) => hasDep(deps, /^unocss$/),
        docs: 'https://unocss.dev',
    },
    {
        id: 'bulma',
        name: 'Bulma',
        match: (deps) => hasDep(deps, /^bulma$/),
        docs: 'https://bulma.io/documentation/',
    },
    {
        id: 'pico',
        name: 'Pico CSS',
        match: (deps) => hasDep(deps, /^@picocss\/pico$/),
        docs: 'https://picocss.com/docs',
    },
    {
        id: 'uikit',
        name: 'UIkit',
        match: (deps) => hasDep(deps, /^uikit$/),
        docs: 'https://getuikit.com/docs/introduction',
    },
    {
        id: 'foundation',
        name: 'Foundation',
        match: (deps) => hasDep(deps, /^foundation-sites$/),
        docs: 'https://get.foundation/sites/docs/',
    },
    {
        id: 'uswds',
        name: 'US Web Design System',
        match: (deps) => hasDep(deps, /^@uswds\/uswds$|^uswds$/),
        docs: 'https://designsystem.digital.gov/components/overview/',
    },
    {
        id: 'govuk',
        name: 'GOV.UK Design System',
        match: (deps) => hasDep(deps, /^govuk-frontend$/),
        docs: 'https://design-system.service.gov.uk/components/',
    },
    {
        id: 'streamlit',
        name: 'Streamlit',
        match: (_deps, _root, has) => has('py:streamlit'),
        docs: 'https://docs.streamlit.io/develop/api-reference',
        theming: 'https://docs.streamlit.io/develop/concepts/configuration/theming',
    },
    {
        id: 'gradio',
        name: 'Gradio',
        match: (_deps, _root, has) => has('py:gradio'),
        docs: 'https://www.gradio.app/docs',
        theming: 'https://www.gradio.app/guides/theming-guide',
    },
    {
        id: 'nicegui',
        name: 'NiceGUI',
        match: (_deps, _root, has) => has('py:nicegui'),
        docs: 'https://nicegui.io/documentation',
    },
    {
        id: 'dash',
        name: 'Plotly Dash',
        match: (_deps, _root, has) => has('py:dash'),
        docs: 'https://dash.plotly.com/',
    },
    {
        id: 'dash-bootstrap',
        name: 'Dash Bootstrap Components',
        match: (_deps, _root, has) => has('py:dash-bootstrap-components'),
        docs: 'https://www.dash-bootstrap-components.com/docs',
    },
    {
        id: 'dash-mantine',
        name: 'Dash Mantine Components',
        match: (_deps, _root, has) => has('py:dash-mantine-components'),
        docs: 'https://www.dash-mantine-components.com/',
    },
    {
        id: 'reflex',
        name: 'Reflex',
        match: (_deps, _root, has) => has('py:reflex'),
        docs: 'https://reflex.dev/docs/library/',
    },
    {
        id: 'panel',
        name: 'Panel',
        match: (_deps, _root, has) => has('py:panel'),
        docs: 'https://panel.holoviz.org/reference/index.html',
    },
    {
        id: 'shiny-python',
        name: 'Shiny for Python',
        match: (_deps, _root, has) => has('py:shiny'),
        docs: 'https://shiny.posit.co/py/components/',
    },
    {
        id: 'mudblazor',
        name: 'MudBlazor',
        match: (_deps, _root, has) => has('net:mudblazor'),
        docs: 'https://mudblazor.com/components/list',
    },
    {
        id: 'radzen',
        name: 'Radzen Blazor',
        match: (_deps, _root, has) => has('net:radzen.blazor'),
        docs: 'https://blazor.radzen.com/',
    },
    {
        id: 'fluentui-blazor',
        name: 'Fluent UI Blazor',
        match: (_deps, _root, has) => has('net:microsoft.fluentui.aspnetcore.components'),
        docs: 'https://www.fluentui-blazor.net/',
    },
    {
        id: 'filament',
        name: 'Filament',
        match: (_deps, _root, has) => has('php:filament/filament'),
        docs: 'https://filamentphp.com/docs',
    },
    {
        id: 'flux',
        name: 'Flux UI',
        match: (_deps, _root, has) => has('php:livewire/flux'),
        docs: 'https://fluxui.dev/docs',
    },
    {
        id: 'vaadin',
        name: 'Vaadin',
        match: (_deps, _root, has) => has('jvm:vaadin', 'jvm:vaadin-spring-boot-starter'),
        docs: 'https://vaadin.com/docs/latest/components',
    },
];
export function detectDesignStack(projectDir = '.') {
    const root = resolve(projectDir);
    let pkg = {};
    try {
        pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    }
    catch { }
    const deps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
        ...(pkg.peerDependencies ?? {}),
    };
    const packages = packagesOf(root, quickFiles(root));
    const has = (...names) => names.some((n) => packages.has(n));
    const libraries = LIBRARY_DOCS.filter((lib) => lib.match(deps, root, has)).map(({ id, name, docs, theming, components }) => ({
        id,
        name,
        docs,
        ...(theming ? { theming } : {}),
        ...(components ? { components } : {}),
    }));
    const hasComponentsJson = existsSync(join(root, 'components.json'));
    const hasTokensFile = [
        'tokens.json',
        'design-tokens.json',
        'src/styles/tokens.css',
        'tailwind.config.js',
        'tailwind.config.ts',
        'tailwind.config.mjs',
    ].filter((f) => existsSync(join(root, f)));
    return { root, libraries, hasComponentsJson, tokenFiles: hasTokensFile };
}
// Explicit fallback presets only — normal research discovers fresh exemplars for the user's domain via web search.
const PRESETS = {
    inspector: [
        { slug: 'linear', name: 'Linear — Workspace & Issue UI', url: 'https://linear.app', for: ['sidecar', 'inspector', 'triage'] },
        { slug: 'vercel-geist', name: 'Vercel Geist Design System', url: 'https://vercel.com/geist/introduction', for: ['sidecar', 'tokens', 'components'] },
        { slug: 'raycast', name: 'Raycast — Command & Utility UI', url: 'https://www.raycast.com', for: ['sidecar', 'dock', 'cmdk'] },
    ],
    settings: [
        { slug: 'linear-features', name: 'Linear — Product UI', url: 'https://linear.app/features', for: ['settings', 'forms'] },
        { slug: 'vercel-geist', name: 'Vercel Geist Design System', url: 'https://vercel.com/geist/introduction', for: ['settings', 'tokens'] },
        { slug: 'stripe-docs', name: 'Stripe Documentation', url: 'https://docs.stripe.com', for: ['settings', 'navigation'] },
    ],
    dashboard: [
        { slug: 'vercel-geist', name: 'Vercel Geist Design System', url: 'https://vercel.com/geist/introduction', for: ['dashboard', 'data'] },
        { slug: 'linear', name: 'Linear — Workspace', url: 'https://linear.app', for: ['dashboard', 'lists'] },
        { slug: 'stripe', name: 'Stripe', url: 'https://stripe.com', for: ['dashboard', 'cards'] },
    ],
    forms: [
        { slug: 'stripe', name: 'Stripe', url: 'https://stripe.com', for: ['forms', 'checkout'] },
        { slug: 'vercel-geist', name: 'Vercel Geist Design System', url: 'https://vercel.com/geist/introduction', for: ['forms', 'inputs'] },
        { slug: 'linear', name: 'Linear', url: 'https://linear.app', for: ['forms', 'editors'] },
    ],
    landing: [
        { slug: 'linear', name: 'Linear', url: 'https://linear.app', for: ['landing', 'hero'] },
        { slug: 'stripe', name: 'Stripe', url: 'https://stripe.com', for: ['landing', 'typography'] },
        { slug: 'raycast', name: 'Raycast', url: 'https://www.raycast.com', for: ['landing', 'cta'] },
    ],
};
const usage = `usage: research.mjs <url...> [--pages 5] [--viewports 390x844,768x1024,1440x900] [--target ${Object.keys(TARGET_VIEWPORTS).join('|')}] [--slugs a,b] [--for screens] [--dir .loupe/references] [--port N] [--json out.json]
       research.mjs --where [${Object.keys(WHERE).join('|')}] | --check [slug,…]
       research.mjs --detect-stack [project-dir] [--json out.json]
       research.mjs --preset <${Object.keys(PRESETS).join('|')}> [options]
       research.mjs --list-presets`;
const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
    const args = process.argv.slice(2);
    if (!args.length || args.includes('--help')) {
        console.log(usage);
        process.exit(0);
    }
    if (args.includes('--list-presets')) {
        for (const [k, list] of Object.entries(PRESETS)) {
            console.log(`${k}: ${list.map((x) => `${x.slug} (${x.url})`).join(', ')}`);
        }
        process.exit(0);
    }
    const valueFlags = new Set([
        '--pages',
        '--where',
        '--check',
        '--preset',
        '--slugs',
        '--for',
        '--dir',
        '--viewports',
        '--target',
        '--port',
        '--json',
    ]);
    const opt = (flag, fallback) => {
        const i = args.indexOf(flag);
        return i >= 0 ? (args[i + 1] ?? fallback) : fallback;
    };
    const jsonOut = opt('--json', '');
    if (args.includes('--where')) {
        const need = args[args.indexOf('--where') + 1] ?? '';
        if (need && !WHERE[need]) {
            console.error(`--where is one of ${Object.keys(WHERE).join(', ')}`);
            process.exit(2);
        }
        console.log(whereText(need));
        process.exit(0);
    }
    if (args.includes('--check')) {
        const refs = resolve(opt('--dir', '.loupe/references'));
        const named = args[args.indexOf('--check') + 1];
        const all = studied(refs);
        const slugs = named && !named.startsWith('--') ? named.split(',') : all.filter((d) => Boolean(studyOf(join(refs, d))));
        if (!slugs.length) {
            console.error(`no studied reference in ${refs}`);
            process.exit(1);
        }
        let lacking = 0;
        for (const slug of slugs) {
            const dir = join(refs, slug);
            const ref = (() => {
                try {
                    return JSON.parse(readFileSync(join(dir, 'ref.json'), 'utf8'));
                }
                catch {
                    return null;
                }
            })();
            const gaps = missing(studyOf(dir), ref, dir);
            lacking += gaps.length;
            console.log(`${gaps.length ? 'incomplete' : 'complete  '}  ${slug}${gaps.map((g) => `\n  ${g}`).join('')}`);
        }
        process.exit(lacking ? 1 : 0);
    }
    if (args.includes('--detect-stack')) {
        const dirArg = args.find((a, i) => !a.startsWith('--') && !valueFlags.has(args[i - 1])) ?? '.';
        const stack = detectDesignStack(dirArg);
        if (jsonOut) {
            const out = resolve(jsonOut);
            mkdirSync(dirname(out), { recursive: true });
            writeFileSync(out, JSON.stringify(stack, null, 2) + '\n');
        }
        if (!stack.libraries.length) {
            console.log(`design stack (${stack.root}): custom CSS / no third-party UI library detected`);
        }
        else {
            console.log(`design stack (${stack.root}): ${stack.libraries.map((l) => l.name).join(', ')}`);
            for (const lib of stack.libraries) {
                console.log(`  - ${lib.name}: ${lib.docs}${lib.theming ? `  (theming: ${lib.theming})` : ''}${lib.components ? `  (components: ${lib.components})` : ''}`);
            }
        }
        if (stack.tokenFiles.length)
            console.log(`  token/config files: ${stack.tokenFiles.join(', ')}`);
        process.exit(0);
    }
    const readProfileViewports = () => {
        try {
            const p = JSON.parse(readFileSync(resolve('.claude/loupe.json'), 'utf8'));
            const v = p?.viewports;
            if (!v)
                return null;
            if (Array.isArray(v.sizes) && v.sizes.length) {
                const sizes = v.sizes.filter((x) => typeof x === 'string' && /^\d+x\d+$/.test(x));
                if (sizes.length)
                    return sizes;
            }
            const list = [v.mobile, v.desktop].filter((x) => typeof x === 'string' && /^\d+x\d+$/.test(x));
            return list.length ? list : null;
        }
        catch {
            return null;
        }
    };
    const presetName = opt('--preset', '');
    const outDir = resolve(opt('--dir', '.loupe/references'));
    const pages = Number(opt('--pages', '5'));
    if (!Number.isInteger(pages) || pages < 0 || pages > 12) {
        console.error('--pages is a whole number up to 12');
        process.exit(2);
    }
    const targetName = opt('--target', '');
    const vpArg = opt('--viewports', '');
    const port = opt('--port', '');
    const forList = opt('--for', '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    const slugOverrides = opt('--slugs', '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    let viewports = [];
    if (vpArg) {
        viewports = vpArg
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    else if (targetName) {
        if (!TARGET_VIEWPORTS[targetName]) {
            console.error(`unknown --target "${targetName}" — use: ${Object.keys(TARGET_VIEWPORTS).join(', ')}`);
            process.exit(2);
        }
        viewports = TARGET_VIEWPORTS[targetName];
    }
    else {
        // Default to full responsive coverage (phone + tablet + desktop) or the project profile's viewports.sizes
        viewports = readProfileViewports() ?? TARGET_VIEWPORTS.responsive;
    }
    if (!viewports.length || !viewports.every((v) => /^\d+x\d+$/.test(v))) {
        console.error(`invalid viewport(s): ${viewports.join(', ')} — expected WxH (e.g. 390x844,768x1024,1440x900)`);
        process.exit(2);
    }
    const positionalUrls = args.filter((a, i) => !a.startsWith('--') && !valueFlags.has(args[i - 1]));
    const slugFromUrl = (raw) => {
        try {
            const u = new URL(raw);
            const host = u.hostname.replace(/^www\./, '').split('.')[0];
            const seg = u.pathname.split('/').filter(Boolean)[0];
            return (seg ? `${host}-${seg}` : host).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'ref';
        }
        catch {
            return 'ref';
        }
    };
    let targets = [];
    if (presetName) {
        if (!PRESETS[presetName]) {
            console.error(`unknown preset "${presetName}" — available: ${Object.keys(PRESETS).join(', ')}`);
            process.exit(2);
        }
        targets = PRESETS[presetName].map((t) => ({ ...t, for: forList.length ? forList : t.for }));
    }
    for (let i = 0; i < positionalUrls.length; i++) {
        const url = positionalUrls[i];
        if (!/^https?:\/\//i.test(url)) {
            console.error(`not a valid http(s) URL: ${url}`);
            process.exit(2);
        }
        const slug = slugOverrides[i] || slugFromUrl(url);
        targets.push({ slug, name: slug, url, for: forList });
    }
    if (!targets.length) {
        console.error(`provide one or more URLs (discovered for the user's domain) or --preset\n${usage}`);
        process.exit(2);
    }
    const detectedStack = detectDesignStack('.');
    const results = [];
    const began = Date.now();
    const at = port ? Number(port) : await freePort();
    const top = (list, n) => (list ?? []).slice(0, n).map((x) => x.value);
    const summary = (m) => ({
        background: top(m?.background, 4),
        text: top(m?.color, 4),
        border: top(m?.border, 3),
        fontSizes: top(m?.fontSize, 6),
        radii: top(m?.borderRadius, 5),
        gaps: top(m?.gap, 4),
        contentWidth: top(m?.contentWidth, 2),
        type: m?.roles,
    });
    const launched = await cdp(at, 'launch', 'about:blank', '--headless');
    if (launched.code) {
        console.error(`Loupe couldn't start its browser: ${launched.err.trim().split('\n')[0]}`);
        process.exit(1);
    }
    try {
        const queue = targets.map((t, i) => ({ ...t, id: i }));
        const work = async () => {
            for (let t; (t = queue.shift());) {
                const dir = join(outDir, t.slug);
                const refPath = join(dir, 'ref.json');
                try {
                    const doc = await study(at, {
                        url: t.url,
                        dir,
                        sizes: viewports,
                        pages,
                        want: forList.flatMap((f) => f.split(/\s+/)).filter((w) => w.length > 3),
                        id: t.id,
                        say: (line) => console.log(`  ${line}`),
                    });
                    const existing = (() => {
                        try {
                            return JSON.parse(readFileSync(refPath, 'utf8'));
                        }
                        catch {
                            return {};
                        }
                    })();
                    const largest = [...viewports].sort((a, b) => parseInt(b, 10) - parseInt(a, 10))[0];
                    const list = (v) => (Array.isArray(v) ? v : []);
                    const ref = {
                        ...existing,
                        name: (existing.name !== t.slug && existing.name) || (t.name !== t.slug && t.name) || doc.name || t.slug,
                        source: t.url,
                        added: existing.added || new Date().toISOString().slice(0, 10),
                        viewports,
                        for: list(existing.for).length ? existing.for : t.for,
                        borrow: list(existing.borrow),
                        avoid: list(existing.avoid),
                        // Notes on pictures that are no longer there say nothing.
                        learned: list(existing.learned).filter((l) => {
                            const pic = l && typeof l === 'object' ? l.picture : undefined;
                            return Boolean(pic && existsSync(join(dir, String(pic))));
                        }),
                        measured: summary(doc.measured[largest]),
                        measuredByViewport: Object.fromEntries(Object.entries(doc.measured).map(([z, m]) => [z, summary(m)])),
                    };
                    writeFileSync(refPath, JSON.stringify(ref, null, 2) + '\n');
                    writeFileSync(join(dir, 'index.html'), picturesPage({ ...doc, name: String(ref.name), screens: doc.screens }));
                    const parts = doc.screens.flatMap((s) => s.inside);
                    const count = (k) => parts.filter((i) => i.kind === k).length;
                    const pictures = doc.screens.reduce((n, s) => n +
                        Object.keys(s.pictures).length +
                        s.inside.reduce((m, i) => m + Object.keys(i.pictures).length, 0), 0);
                    results.push({
                        slug: t.slug,
                        name: ref.name,
                        url: t.url,
                        ok: true,
                        viewports,
                        dir,
                        ref: refPath,
                        study: join(dir, 'study.json'),
                        index: join(dir, 'index.html'),
                        pages: doc.screens.map((s) => s.url),
                        pictures,
                        absent: doc.absent,
                        failed: doc.failed,
                        measured: ref.measured,
                    });
                    console.log(`STUDIED  ${t.slug}  ${t.url}\n  ${doc.screens.length} pages, ${count('section')} sections, ${count('menu')} menus, ${count('opened')} opened, ${count('control')} controls, ${pictures} pictures\n  ${join(dir, 'index.html')}`);
                    for (const s of doc.screens)
                        console.log(`  ${s.folder}/  ${s.name}  ${s.url}`);
                    for (const [part, why] of Object.entries(doc.absent))
                        console.log(`  without ${part}: ${why}`);
                    for (const f of doc.failed)
                        console.log(`  left out ${f.url}: ${f.why}`);
                }
                catch (e) {
                    results.push({
                        slug: t.slug,
                        name: t.name,
                        url: t.url,
                        ok: false,
                        error: errorMessage(e).split('\n')[0],
                    });
                    console.error(`FAILED   ${t.slug}  ${t.url}: ${errorMessage(e).split('\n')[0]}`);
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(2, targets.length) }, work));
    }
    finally {
        const mine = readLaunched().find((b) => Number(b.port) === at);
        await cdp(at, 'close');
        if (mine?.profile) {
            try {
                rmSync(mine.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
            }
            catch { }
        }
    }
    if (results.some((r) => r.ok)) {
        console.log(`\nin ${Math.round((Date.now() - began) / 1000)} s. Next: look at the parts, write borrow, avoid and learned in each ref.json, then: research.mjs --check`);
    }
    if (detectedStack.libraries.length) {
        console.log(`DETECTED LIBRARIES: ${detectedStack.libraries.map((l) => `${l.name} (${l.docs})`).join(' · ')}`);
    }
    if (jsonOut) {
        const out = resolve(jsonOut);
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, JSON.stringify({ capturedAt: new Date().toISOString(), viewports, detectedStack, results }, null, 2) + '\n');
    }
    process.exitCode = results.some((r) => r.ok) ? 0 : 1;
}
