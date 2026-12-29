// app.json: read, checked, and guessed when it isn't there. Files only, and one browser for screensFrom.
import { symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { checkApp, loadApp, placesOf, resolveScreens } from '../../scripts/lib/app-list.mjs';
import { loadProfile } from '../../scripts/lib/cdp-connect.mjs';
import { appJson, node, project, script, serveApp, TOUR } from './sample.mjs';
export default async function ({ check, ports }) {
    const url = `http://127.0.0.1:${ports.app}/`;
    const p = project({ app: appJson(url) });
    const empty = [];
    try {
        // ---- a good one
        let a = await loadApp(p.dir);
        check('a good app.json is read, with no problems', a.from === 'app.json' && !a.errors.length && !a.warnings.length, a.errors);
        check('all 300 screens are listed, in order', a.screens.length === 300 && a.screens[299].name === TOUR[299][1]);
        check('every screen has its own id that scope.md can hold', new Set(a.screens.map((s) => s.id)).size === 300 && a.screens.every((s) => /^[a-z0-9][\w-]*$/.test(s.id)) && a.screens[1].id === 'home-nothing-yet', a.screens[1].id);
        check('every screen has its full address', a.screens[0].url === `${url}#view=home&state=everyday`, a.screens[0].url);
        // ---- one screen in several states, and its twin in the other theme
        const doc = appJson(url), at = (state, theme) => ({ group: 'Settings', name: 'Members', path: '#m', ...(state && { state }), ...(theme && { theme }) });
        const { app: many, errors: none } = checkApp({ ...doc, screens: [at('A few'), at('A few', 'light'), at('None yet')] }, { project: p.dir });
        check('states of one screen share its title, each with a name and id of its own', !none.length && many.screens.every((s) => s.title === 'Members') && many.screens.map((s) => s.name).join('|') === 'Members, A few|Members, A few, light|Members, None yet' && new Set(many.screens.map((s) => s.id)).size === 3, many.screens);
        check('a theme is light or dark', checkApp({ ...doc, screens: [at('', 'sepia')] }, { project: p.dir }).errors[0]?.code === 'wrong-type');
        check('routes are guessed as places', JSON.stringify(placesOf(['/settings/team-members', '/', '/settings', '/about']).map((s) => [s.group, s.name])) === JSON.stringify([['Main', 'Home'], ['Main', 'About'], ['Settings', 'Team members'], ['Settings', 'Overview']]));
        // ---- each thing that can be wrong, in plain words with a code
        const bad = (name, change, code, words) => {
            const doc = appJson(url);
            const { errors } = checkApp(change(doc) ?? doc, { project: p.dir });
            check(name, errors.length === 1 && errors[0].code === code && words.test(errors[0].message), errors);
        };
        bad('not an object', () => [], 'wrong-type', /should be an object/);
        bad('no url', (d) => { delete d.url; }, 'missing', /url/);
        bad('a url that is not one', (d) => { d.url = 'my app'; }, 'bad-url', /full address/);
        bad('a url on the internet', (d) => { d.url = 'https://example.org/'; }, 'not-local', /this computer/);
        bad('a url that only looks local', (d) => { d.url = 'http://127.0.0.1.example.org/'; }, 'not-local', /this computer/);
        bad('a file: url', (d) => { d.url = 'file:///C:/x.html'; }, 'bad-url', /http/);
        bad('no list at all', (d) => { delete d.screens; }, 'no-list', /screens or screensFrom/);
        bad('two lists', (d) => { d.screensFrom = { expression: 'TOUR' }; }, 'both-lists', /not both/);
        bad('an empty list', (d) => { d.screens = []; }, 'no-list', /empty/);
        bad('a screen with no name', (d) => { delete d.screens[4].name; }, 'missing', /screen 5.*name/);
        bad('a screen on another site', (d) => { d.screens[2].path = '//example.org/x'; }, 'not-local', /screen 3/);
        bad('a screen that is a script', (d) => { d.screens[2].path = 'javascript:alert(1)'; }, 'not-local', /screen 3/);
        bad('a screen file outside the project', (d) => { d.screens[0].files = ['../secret.txt']; }, 'outside', /outside the project/);
        bad('a playbook file outside the project', (d) => { d.playbook[0].file = 'docs/../../x.md'; }, 'outside', /outside the project/);
        bad('a playbook file by full path', (d) => { d.playbook[0].file = process.platform === 'win32' ? 'C:\\Windows\\win.ini' : '/etc/passwd'; }, 'outside', /outside the project/);
        bad('a watched folder outside the project', (d) => { d.watch = ['..']; }, 'outside', /outside the project/);
        bad('two screens with one id', (d) => { d.screens[0].id = 'x'; d.screens[1].id = 'x'; }, 'duplicate', /"x"/);
        bad('a check without a command', (d) => { delete d.checks[0].command; }, 'missing', /check 1.*command/);
        bad('screensFrom without an expression', (d) => { delete d.screens; d.screensFrom = {}; }, 'missing', /expression/);
        check('a remote url is fine when the profile allows it', !checkApp(appJson('https://example.org/'), { project: p.dir, remote: true }).errors.length);
        const names = checkApp({ ...appJson(url), screens: [{ group: 'Häuser', name: '図書館', path: '#a' }, { group: 'A', name: 'B', path: '#b' }, { group: 'A', name: 'B', path: '#c' }, { group: 'a', name: 'b', path: '#c' }] }, { project: p.dir }).app.screens.map((s) => s.id);
        check('names in any script, and twice the same, still get their own ids', new Set(names).size === 4 && names.every((i) => /^[a-z0-9][\w-]*$/.test(i)), names);
        const missing = checkApp({ ...appJson(url), playbook: [{ title: 'Gone', file: 'docs/gone.md' }] }, { project: p.dir });
        check('a file that is not there is a warning, not an error', !missing.errors.length && /gone\.md/.test(missing.warnings[0]?.message ?? ''), missing);
        if (process.platform === 'win32' || process.getuid?.() !== 0) {
            const outside = project();
            empty.push(outside);
            try {
                symlinkSync(outside.dir, join(p.dir, 'docs', 'link'), 'junction');
                const r = checkApp({ ...appJson(url), playbook: [{ title: 'Link', file: 'docs/link/docs/api.yaml' }] }, { project: p.dir });
                check('a link that leads out of the project is outside', r.errors[0]?.code === 'outside', r);
            }
            catch (e) {
                check('a link that leads out of the project is outside', false, e instanceof Error ? e.message : String(e));
            }
        }
        // ---- the file itself
        p.write('.loupe/app.json', '{ "name": ');
        a = await loadApp(p.dir);
        check('a file that is not JSON says so and does not throw', a.errors[0]?.code === 'bad-json' && !a.screens.length, a.errors);
        p.write('.claude/loupe.json', { app: 'boards/none.json' });
        a = await loadApp(p.dir);
        check('a named file that is not there', a.errors[0]?.code === 'no-file' && /boards\/none\.json/.test(a.errors[0].message), a.errors);
        p.write('.claude/loupe.json', { app: '../x.json' });
        a = await loadApp(p.dir);
        check('a named file outside the project', a.errors[0]?.code === 'outside', a.errors);
        p.write('.loupe/profile.json', { app: '.loupe/current.json' });
        check('the host-neutral profile wins over the legacy Claude path', loadProfile(p.dir).app === '.loupe/current.json', loadProfile(p.dir));
        p.write('.loupe/profile.json', { app: '.loupe/app.json' });
        // ---- no file: a guess from the routes
        const g = project({ app: null, profile: { app: undefined, url: 'http://localhost:5173' }, files: { 'src/router.js': `const routes = [{ path: '/' }, { path: '/loans' }, { path: '/members/:id' }, { path: '*' }]` } });
        empty.push(g);
        a = await loadApp(g.dir);
        check('without app.json, the routes discover.mjs finds, marked as guessed', a.from === 'guessed' && a.guessed && a.screens.some((s) => s.path === '/loans' && s.guessed), a.screens);
        check('a guess leaves out routes that need a value', !a.screens.some((s) => /[:*]/.test(s.path)), a.screens);
        g.write('.claude/loupe.json', { app: '.loupe/app.json', url: 'http://localhost:5173' });
        a = await loadApp(g.dir);
        check('a profile that names the usual file before it is written gets the guess too', a.guessed && !a.errors.length, a.errors);
        // ---- the command
        p.write('.claude/loupe.json', { app: '.loupe/app.json' });
        p.write('.loupe/app.json', { ...appJson(url), url: 'https://example.org/' });
        let r = await node(script('app.mjs'), ['check', p.dir]);
        check('app.mjs check exits 1 and says what to change', r.code === 1 && /not-local/.test(r.stdout) && /this computer/.test(r.stdout), r);
        p.write('.loupe/app.json', appJson(url));
        r = await node(script('app.mjs'), ['check', p.dir]);
        check('app.mjs check exits 0 on a good file', r.code === 0 && /300 screens in 11 groups/.test(r.stdout), r);
        r = await node(script('app.mjs'), ['init', p.dir]);
        check('app.mjs init never overwrites a file', r.code === 2 && /already/.test(r.stderr), r);
        r = await node(script('app.mjs'), ['init', g.dir]);
        check('app.mjs init writes the guess for you to finish', r.code === 0 && JSON.parse(g.read('.loupe/app.json')).screens.some((s) => s.path === '/loans'), r);
        // ---- screensFrom, in the page
        const app = await serveApp(p.dir, ports.app);
        try {
            p.write('.loupe/app.json', (() => { const { screens, ...d } = appJson(url); return { ...d, screensFrom: { expression: "TOUR.map(([group, name, hash]) => ({ group, name, path: '#' + hash }))" } }; })());
            a = await loadApp(p.dir);
            check('screensFrom is not run just by reading the file', a.pending && !a.screens.length && !app.state.hits.length, a.errors);
            a = await resolveScreens(p.dir, { port: ports.browser });
            check('screensFrom reads all 300 from the page', a.screens.length === 300 && !a.errors.length && a.screens[1].id === 'home-nothing-yet', a.errors);
            a = await loadApp(p.dir);
            check('and they are remembered', a.screens.length === 300 && !a.pending);
            const free = await fetch(`http://127.0.0.1:${ports.browser}/json/version`).then(() => false, () => true);
            check('its browser is closed again', free);
            p.write('.loupe/app.json', { ...JSON.parse(p.read('.loupe/app.json')), screensFrom: { expression: 'NOPE.map((x) => x)' } });
            a = await resolveScreens(p.dir, { port: ports.browser, patience: 1500 });
            check('an expression that fails says what the page said', a.errors[0]?.code === 'page-error' && /NOPE/.test(a.errors[0].message), a.errors);
            p.write('.loupe/app.json', { ...JSON.parse(p.read('.loupe/app.json')), screensFrom: { expression: "[{ group: 'x', name: 'y', path: 'https://example.org/' }]" } });
            a = await resolveScreens(p.dir, { port: ports.browser, patience: 1500 });
            check('a list from the page is checked the same way', a.errors[0]?.code === 'not-local', a.errors);
        }
        finally {
            await app.stop();
        }
        a = await resolveScreens(p.dir, { port: ports.browser, patience: 1500 });
        check('an app that is not running says so, and how to start it', a.errors[0]?.code === 'not-running' && /isn't running/.test(a.errors[0].message), a.errors);
    }
    finally {
        p.remove();
        for (const e of empty)
            e.remove();
    }
}
