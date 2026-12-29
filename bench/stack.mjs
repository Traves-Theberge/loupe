#!/usr/bin/env node
// Loupe — what a project outside package.json is made with, its pages and how it is started.   node bench/stack.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { detectDesignStack } from '../scripts/research.mjs';
const dir = mkdtempSync(join(tmpdir(), 'loupe-stack-'));
const scripts = join(import.meta.dirname, '..', 'scripts');
let bad = 0;
const ok = (what, yes, got) => {
    console.log(`${yes ? 'ok  ' : 'FAIL'} ${what}${yes ? '' : `: ${JSON.stringify(got)}`}`);
    if (!yes)
        bad++;
};
const CASES = [
    [
        'Streamlit, from its import alone',
        { 'app.py': 'import streamlit as st\nst.title("Stock")\n', 'pages/2_Team_plans.py': 'import streamlit as st\n' },
        'Streamlit',
        ['/', '/Team_plans'],
        'streamlit run app.py',
        'streamlit',
    ],
    [
        'Dash, not the Flask under it',
        { 'requirements.txt': 'dash==4.0\nflask\ndash-mantine-components\n', 'app.py': 'import dash\ndash.register_page("a", path="/rain")\n' },
        'Dash',
        ['/rain'],
        'python app.py',
        'dash-mantine',
    ],
    [
        'Gradio in pyproject.toml',
        { 'pyproject.toml': '[project]\nname = "caption"\ndependencies = ["gradio>=6", "fastapi"]\n' },
        'Gradio',
        [],
        null,
        'gradio',
    ],
    [
        'NiceGUI',
        { 'main.py': "from nicegui import ui\n@ui.page('/plants')\ndef p(): ...\n" },
        'NiceGUI',
        ['/plants'],
        'python main.py',
        'nicegui',
    ],
    [
        'Flask, with a page that needs a value',
        { 'app.py': "from flask import Flask\n@app.route('/')\n@app.route('/post/<int:n>')\n@app.route('/save', methods=['POST'])\n" },
        'Flask',
        ['/', '/post/:n'],
        'flask run',
        null,
    ],
    [
        'Django',
        {
            'requirements.txt': 'Django>=6\n',
            'site/urls.py': "urlpatterns = [\n  path('admin/', admin.site.urls),\n  path('about/', views.about),\n]\n",
        },
        'Django',
        ['/about'],
        'python manage.py runserver',
        null,
    ],
    [
        'Blazor',
        { 'App.csproj': '<Project><PackageReference Include="MudBlazor" Version="8" /></Project>', 'Pages/Counter.razor': '@page "/counter"\n' },
        'Blazor',
        ['/counter'],
        'dotnet watch',
        'mudblazor',
    ],
    [
        'Laravel, before what it has from npm',
        {
            'composer.json': '{"require":{"laravel/framework":"^12","livewire/flux":"^2"}}',
            'package.json': '{"devDependencies":{"alpinejs":"3"}}',
            'routes/web.php': "Route::get('/bookings', X::class);",
        },
        'Laravel',
        ['/bookings'],
        'php artisan serve',
        'flux',
    ],
    [
        'Rails',
        { Gemfile: 'gem "rails", "~> 8"\n', 'config/routes.rb': 'root "home#index"\nget "help", to: "x#y"\n' },
        'Rails',
        ['/', '/help'],
        'bin/rails server',
        null,
    ],
    [
        'Phoenix',
        { 'mix.exs': '{:phoenix, "~> 1.8"}', 'lib/w/router.ex': '  live "/boats", BoatLive\n' },
        'Phoenix',
        ['/boats'],
        'mix phx.server',
        null,
    ],
    ['Base UI', { 'package.json': '{"dependencies":{"react":"19","@base-ui/react":"1"}}' }, 'React', [], undefined, 'base-ui'],
    [
        "a module of the project's own, named like a framework",
        { 'panel.py': 'x = 1\n', 'main.py': 'import panel\n', 'index.html': '<p>hi' },
        'Plain HTML',
        [],
        undefined,
        null,
    ],
    [
        'installed packages are not the project',
        { 'tools/pyvenv.cfg': '', 'tools/x.py': 'import streamlit\n', 'index.html': '<p>hi' },
        'Plain HTML',
        [],
        undefined,
        null,
    ],
];
try {
    CASES.forEach(([what, files, name, pages, start, library], i) => {
        const at = join(dir, String(i));
        for (const [f, t] of Object.entries(files)) {
            mkdirSync(dirname(join(at, f)), { recursive: true });
            writeFileSync(join(at, f), t);
        }
        const run = spawnSync(process.execPath, [join(scripts, 'discover.mjs'), at], { encoding: 'utf8' });
        const got = JSON.parse(run.stdout || '{}');
        const first = got.frameworks?.[0];
        ok(what, first?.name === name && first.start === start, got.frameworks);
        ok('  its pages', JSON.stringify(got.routes?.declared?.toSorted()) === JSON.stringify(pages.toSorted()), got.routes?.declared);
        const has = detectDesignStack(at).libraries.map((l) => l.id);
        if (library !== null)
            ok(`  its UI library, ${library}`, has.includes(library), has);
    });
}
finally {
    rmSync(dir, { recursive: true, force: true });
}
console.log(bad ? `${bad} failed` : 'all pass');
process.exit(bad ? 1 : 0);
