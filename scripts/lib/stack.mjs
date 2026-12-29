// Loupe — what a project outside package.json is made with: Python, .NET, PHP, Ruby, Elixir, Go, Rust, Java and R.
// It reads their package files, and a Python script's imports, as many small apps have nothing else.
// A module of the project's own that shares a framework's name isn't taken for it.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
const SKIP = /^(node_modules|\..*|dist|build|out|coverage|vendor|target|venv|env|site-packages|__pycache__|obj|deps|_build)$/i;
const read = (filePath) => {
    try {
        return readFileSync(filePath, 'utf8');
    }
    catch {
        return '';
    }
};
const all = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
/** Whether a folder holds installed packages, not the project's own code. */
export const installed = (dir) => /(^|[\\/])(site-packages|__pycache__)$/.test(dir) || existsSync(join(dir, 'pyvenv.cfg'));
/** The files a quick look at a project needs. */
export function quickFiles(root, most = 5000) {
    const files = [];
    const walk = (dir, depth) => {
        let list = [];
        try {
            list = readdirSync(dir, { withFileTypes: true });
        }
        catch { }
        for (const entry of list) {
            if (files.length >= most)
                return;
            const fullPath = join(dir, entry.name);
            if (!entry.isDirectory()) {
                files.push(fullPath);
            }
            else if (depth < 5 && !SKIP.test(entry.name) && !installed(fullPath)) {
                walk(fullPath, depth + 1);
            }
        }
    };
    walk(root, 0);
    return files;
}
const READERS = [
    [
        'py',
        /(^|\/)(requirements[^/]*|requirements\/[^/]+)\.(txt|in)$/i,
        (t) => all(t, /^\s*([A-Za-z][\w.-]*)/gm),
    ],
    [
        'py',
        /(^|\/)(pyproject\.toml|Pipfile|setup\.(py|cfg)|environment\.ya?ml)$/,
        (t) => [
            ...all(t, /["']([A-Za-z][\w.-]*)\s*(?:\[[^\]]*\])?\s*(?:[<>=!~;@ ][^"'\n]*)?["']/g),
            ...all(t, /^\s*-?\s*([A-Za-z][\w.-]*)\s*(?:=|$)/gm),
        ],
    ],
    [
        'py',
        /\.py$/,
        (t) => all(t, /^(?:import|from)[ \t]+([A-Za-z]\w*)/gm),
    ],
    [
        'php',
        /(^|\/)composer\.json$/,
        (t) => {
            try {
                const parsed = JSON.parse(t);
                return Object.keys({ ...parsed.require, ...parsed['require-dev'] });
            }
            catch {
                return [];
            }
        },
    ],
    ['rb', /(^|\/)Gemfile$/, (t) => all(t, /^\s*gem\s+["']([^"']+)["']/gm)],
    ['ex', /(^|\/)mix\.exs$/, (t) => all(t, /\{:(\w+)\s*,/g)],
    [
        'net',
        /\.(cs|fs|vb)proj$/,
        (t) => [
            ...all(t, /PackageReference\s+Include="([^"]+)"/g),
            ...all(t, /Sdk="([^"]+)"/g),
        ],
    ],
    ['rs', /(^|\/)Cargo\.toml$/, (t) => all(t, /^\s*([\w-]+)\s*=/gm)],
    ['go', /(^|\/)go\.mod$/, (t) => all(t, /^\s*(?:require\s+)?([\w.-]+\.[a-z]+\/\S+)\s+v/gm)],
    [
        'jvm',
        /(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/,
        (t) => [
            ...all(t, /<artifactId>([^<]+)</g),
            ...all(t, /["'][\w.-]+:([\w.-]+)(?::[^"']*)?["']/g),
        ],
    ],
    ['r', /\.[Rr]$/, (t) => all(t, /\b(?:library|require)\(\s*["']?([\w.]+)/g)],
];
/** Every package, as "py:streamlit" or "php:laravel/framework", in small letters. */
export function packagesOf(root, files) {
    const found = new Set();
    const own = new Set(files
        .map((f) => relative(root, f).replaceAll('\\', '/'))
        .flatMap((rel) => {
        if (/^(.*\/)?__init__\.py$/.test(rel)) {
            const parent = rel.split('/').at(-2);
            return parent ? [parent] : [];
        }
        return rel.endsWith('.py') ? [basename(rel, '.py')] : [];
    }));
    let pyCount = 0;
    for (const file of files) {
        const rel = relative(root, file).replaceAll('\\', '/');
        for (const [kind, pattern, extract] of READERS) {
            if (!pattern.test(rel))
                continue;
            const isRegularPy = kind === 'py' && rel.endsWith('.py') && basename(rel) !== 'setup.py';
            if (isRegularPy && pyCount++ >= 1500)
                continue;
            for (const name of extract(read(file))) {
                if (rel.endsWith('.py') && own.has(name))
                    continue;
                const normalized = name.toLowerCase().replaceAll('_', kind === 'py' ? '-' : '_');
                found.add(`${kind}:${normalized}`);
            }
        }
    }
    return found;
}
// Name, how it is known, where it runs, and how it is started when nobody said.
const KINDS = [
    ['Streamlit', 'py:streamlit', 8501, 'streamlit run FILE'],
    ['Gradio', 'py:gradio', 7860, 'python FILE'],
    ['NiceGUI', 'py:nicegui', 8080, 'python FILE'],
    ['Dash', 'py:dash', 8050, 'python FILE'],
    ['Reflex', 'py:reflex', 3000, 'reflex run'],
    ['Panel', 'py:panel', 5006, 'panel serve FILE'],
    ['Shiny for Python', 'py:shiny', 8000, 'shiny run FILE'],
    ['Solara', 'py:solara', 8765, 'solara run FILE'],
    ['marimo', 'py:marimo', 2718, 'marimo run FILE'],
    ['Mesop', 'py:mesop', 32123, 'mesop FILE'],
    ['Taipy', 'py:taipy', 5000, 'python FILE'],
    ['Chainlit', 'py:chainlit', 8000, 'chainlit run FILE'],
    ['FastHTML', ['py:python-fasthtml', 'py:fasthtml'], 5001, 'python FILE'],
    ['Flet', 'py:flet', null, null],
    ['Django', 'py:django', 8000, 'python manage.py runserver'],
    ['Flask', 'py:flask', 5000, 'flask run'],
    ['FastAPI', 'py:fastapi', 8000, 'fastapi dev'],
    ['Laravel', 'php:laravel/framework', 8000, 'php artisan serve'],
    ['Symfony', 'php:symfony/framework-bundle', 8000, 'symfony serve'],
    ['Rails', 'rb:rails', 3000, 'bin/rails server'],
    ['Jekyll', 'rb:jekyll', 4000, 'bundle exec jekyll serve'],
    ['Phoenix', 'ex:phoenix', 4000, 'mix phx.server'],
    ['Leptos', 'rs:leptos', 3000, 'cargo leptos watch'],
    ['Dioxus', 'rs:dioxus', 8080, 'dx serve'],
    ['Yew', 'rs:yew', 8080, 'trunk serve'],
    ['templ', 'go:github.com/a-h/templ', null, null],
    ['Vaadin', ['jvm:vaadin', 'jvm:vaadin-spring-boot-starter'], 8080, null],
    ['Thymeleaf', ['jvm:spring-boot-starter-thymeleaf', 'jvm:thymeleaf'], 8080, null],
    ['Shiny', 'r:shiny', null, null],
];
// What Dash is built on, and what Gradio and the like bring along, are not what the page is written with.
const UNDER = {
    Flask: ['Dash'],
    FastAPI: ['NiceGUI', 'Gradio', 'FastHTML', 'Chainlit', 'Reflex', 'Mesop'],
};
/** The frameworks: [{ name, url, start }]. */
export function kindsOf(root, files, packages = packagesOf(root, files)) {
    const rels = files.map((f) => relative(root, f).replaceAll('\\', '/'));
    const any = (re) => rels.some((r) => re.test(r));
    function withFile(start, pkg) {
        const names = Array.isArray(pkg) ? pkg : [pkg];
        const moduleName = names[names.length - 1].slice(3);
        const importRe = new RegExp(`^(import|from)[ \\t]+${moduleName}\\b`, 'm');
        const candidates = files
            .filter((f) => f.endsWith('.py') && importRe.test(read(f)))
            .map((f) => relative(root, f).replaceAll('\\', '/'));
        const rank = (f) => f.split('/').length * 10 -
            (/(^|\/)(streamlit_app|app|main|home)\.py$/i.test(f) ? 5 : 0) +
            (/test/i.test(f) ? 50 : 0);
        const chosen = candidates.sort((a, b) => rank(a) - rank(b))[0];
        if (!chosen)
            return null;
        return start.replace('FILE', /\s/.test(chosen) ? `"${chosen}"` : chosen);
    }
    const out = KINDS
        .filter(([, pkg]) => {
        const names = Array.isArray(pkg) ? pkg : [pkg];
        return names.some((p) => packages.has(p));
    })
        .map(([name, pkg, port, start]) => ({
        name,
        url: port ? `http://localhost:${port}` : null,
        start: start?.includes('FILE') ? withFile(start, pkg) : start,
    }));
    if (any(/\.razor$/)) {
        out.push({ name: 'Blazor', url: 'http://localhost:5000', start: 'dotnet watch' });
    }
    else if (any(/\.cshtml$/)) {
        out.push({ name: 'ASP.NET', url: 'http://localhost:5000', start: 'dotnet watch' });
    }
    const hasWpContent = any(/(^|\/)wp-content\//);
    const hasWpTheme = rels.some((r, i) => /(^|\/)style\.css$/.test(r) && /^\s*\*?\s*Theme Name:/m.test(read(files[i]).slice(0, 800)));
    if (hasWpContent || hasWpTheme) {
        out.push({ name: 'WordPress', url: null, start: null });
    }
    const hasHugoConfig = any(/(^|\/)hugo\.(toml|ya?ml|json)$/);
    const hasHugoLegacy = rels.some((r, i) => /^config\.toml$/.test(r) && /baseURL/i.test(read(files[i])));
    if (hasHugoConfig || hasHugoLegacy) {
        out.push({ name: 'Hugo', url: 'http://localhost:1313', start: 'hugo server' });
    }
    return out.filter((k) => !UNDER[k.name]?.some((higher) => out.some((o) => o.name === higher)));
}
/** The pages these projects declare, as paths. A part that needs a value is written ":id". */
export function pagesOf(root, files) {
    const out = [];
    const add = (rawPath) => {
        const normalized = '/' +
            rawPath
                .replace(/^\/+/, '')
                .replace(/<(?:\w+:)?(\w+)>|\{(\w+)[^}]*\}/g, (_match, a, b) => `:${a ?? b}`)
                .replace(/(.)\/+$/, '$1');
        out.push(normalized);
    };
    for (const file of files) {
        const rel = relative(root, file).replaceAll('\\', '/');
        if (/(^|\/)(tests?|migrations)\//.test(rel) || !/\.(py|razor|cshtml|php|rb|ex)$/.test(rel)) {
            continue;
        }
        const text = read(file);
        if (rel.endsWith('.py')) {
            // Streamlit: every script in pages/, "2_Team_plans.py" as /Team_plans, beside the first page.
            if (/^(import|from)[ \t]+streamlit\b/m.test(text)) {
                const isSubpage = /(^|\/)pages\/[^/]+\.py$/.test(rel);
                if (isSubpage) {
                    add(basename(rel, '.py').replace(/^\d+[_ -]*/, '').replace(/^[^\w]+/, ''));
                }
                else if (/st\.(title|header|set_page_config|write|navigation)\(/.test(text)) {
                    add('');
                }
            }
            for (const p of all(text, /st\.Page\([^)]*?url_path\s*=\s*["']([^"']*)["']/g))
                add(p);
            for (const m of text.matchAll(/@\w+\.route\(\s*["']([^"']*)["']([^)]*)\)/g)) {
                if (!/methods/.test(m[2]) || /GET/.test(m[2]))
                    add(m[1]);
            }
            for (const p of all(text, /@(?:ui|rx)\.page\(\s*(?:route\s*=\s*)?["']([^"']*)["']/g))
                add(p);
            if (/dash/.test(text)) {
                for (const p of all(text, /register_page\([^)]*?\bpath\s*=\s*["']([^"']*)["']/g))
                    add(p);
            }
            if (/HTMLResponse|TemplateResponse|fasthtml/.test(text)) {
                for (const p of all(text, /@\w+\.get\(\s*["']([^"']*)["']/g))
                    add(p);
            }
            if (/(^|\/)urls\.py$/.test(rel)) {
                for (const m of text.matchAll(/^\s*path\(\s*["']([^"']*)["']\s*,\s*(\S*)/gm)) {
                    if (!/^(admin\.|include\()/.test(m[2]))
                        add(m[1]);
                }
            }
        }
        else if (/\.(razor|cshtml)$/.test(rel)) {
            for (const p of all(text, /^@page\s+"([^"]*)"/gm))
                add(p);
        }
        else if (/(^|\/)routes\/web\.php$/.test(rel)) {
            for (const p of all(text, /Route::(?:get|view|livewire)\(\s*["']([^"']*)["']/g))
                add(p);
        }
        else if (/(^|\/)config\/routes\.rb$/.test(rel)) {
            if (/^\s*root\b/m.test(text))
                add('');
            for (const p of all(text, /^\s*get\s+["']([^"']*)["']/gm))
                add(p);
        }
        else if (/router\.ex$/.test(rel)) {
            for (const p of all(text, /^\s*(?:live|get)\s+"([^"]*)"/gm))
                add(p);
        }
    }
    return [...new Set(out)];
}
