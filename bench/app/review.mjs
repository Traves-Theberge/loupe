// The review works from the same list: scope.md written from it, long lists by group with the
// choice recorded, and coverage failing for a listed screen nobody captured. Files only.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coverage, scopeOf, tasksOf } from '../../scripts/coverage.mjs';
import { appJson, node, project, script } from './sample.mjs';
export default async function ({ check }) {
    const url = 'http://127.0.0.1:4999/';
    const small = [{ group: 'Home', name: 'Everyday', path: '#view=home' }, { group: 'Home', name: 'Nothing yet', path: '#view=home&state=empty' }, { group: 'Loans', name: 'A · B · primary', path: '/loans' }];
    const p = project({ app: appJson(url, { screens: small, journeys: [] }) });
    const long = project({ app: appJson(url) }), none = project({ app: null, profile: { app: undefined } }), all = [p, long, none];
    const newRun = (x, id, more = {}) => {
        x.write(`.loupe/runs/${id}/run.json`, { run: id, mode: 'audit', stage: 'discover', viewports: { desktop: '1440x900', mobile: '390x844', sizes: ['390x844', '1440x900'] }, ...more });
        return join(x.loupe, 'runs', id);
    };
    const app = (x, ...a) => node(script('app.mjs'), a, { cwd: x.dir });
    const missing = (dir, item) => coverage(dir, { stage: 'review' }).missing.filter((m) => m.item.endsWith(item));
    try {
        // ---- a short list: everything
        let dir = newRun(p, 'r1');
        check('coverage asks for the app’s list before anything else', missing(dir, 'app-list').length === 1 && /app scope/.test(missing(dir, 'app-list')[0]?.how ?? ''), missing(dir, 'app-list'));
        let r = await app(p, 'scope', dir);
        let scope = scopeOf(dir);
        check('scope.md gets every screen of a short list', r.code === 0 && scope.map((s) => s.id).join() === 'home-everyday,home-nothing-yet,loans-a-b-primary', r);
        const text = readFileSync(join(dir, 'scope.md'), 'utf8');
        check('each with its address and how to reach it', text.includes(`· ${url}#view=home&state=empty · cdp nav "${url}#view=home&state=empty"`) && /then cdp reload/.test(text), text);
        check('the first of each group is primary; a name can’t make itself so', scope.map((s) => s.primary).join() === 'true,false,true' && text.includes('A - B - primary'), text);
        check('the choice is recorded in run.json, beside what was there', (() => { const j = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')); return j.mode === 'audit' && j.app.listed === 3 && j.app.chosen === 3 && j.app.groups.join() === 'Home,Loans' && !j.app.left.length; })(), readFileSync(join(dir, 'run.json'), 'utf8'));
        check('then coverage wants the captures of each one', !missing(dir, 'app-list').length && missing(dir, ':shot:390').length === 3, missing(dir, ':shot:390'));
        // ---- written again: nothing of the reviewer's is lost
        p.write('.loupe/runs/r1/scope.md', text.replace('- [ ] home-everyday', '- [x] home-everyday') + '- [ ] home-menu · Home › menu · / · cdp click "text=Menu"\n\n## Tasks\n- task: borrow · Borrow a book · member · starts home-everyday\n');
        r = await app(p, 'scope', dir);
        scope = scopeOf(dir);
        check('running it again keeps ticks, added lines and tasks, and adds nothing twice', scope.length === 4 && scope[0].ticked && scope.some((s) => s.id === 'home-menu') && tasksOf(dir).join() === 'borrow', readFileSync(join(dir, 'scope.md'), 'utf8'));
        // ---- a listed screen that was not looked at
        const now = readFileSync(join(dir, 'scope.md'), 'utf8');
        p.write('.loupe/runs/r1/scope.md', now.replace(/^.*home-nothing-yet.*\n/m, ''));
        check('a listed screen taken out of scope.md fails, by name', missing(dir, 'home-nothing-yet:in-scope').length === 1, coverage(dir, { stage: 'review' }).missing.map((m) => m.item).slice(0, 5));
        await node(script('coverage.mjs'), ['skip', dir, 'home-nothing-yet:in-scope', 'needs a paid account'], { cwd: p.dir });
        check('unless it is skipped with a reason', !missing(dir, 'home-nothing-yet:in-scope').length);
        p.write('.loupe/runs/r1/scope.md', now);
        p.write('.loupe/app.json', appJson(url, { screens: [...small, { group: 'Loans', name: 'Late', path: '/late' }] }));
        check('a screen added to the app since fails too', missing(dir, 'loans-late:in-scope').length === 1);
        p.write('.loupe/app.json', '{ broken');
        check('a broken app.json does not pass quietly', missing(dir, 'app-list').length === 1 && /app check/.test(missing(dir, 'app-list')[0]?.how ?? ''), missing(dir, 'app-list'));
        // ---- a long list, by group
        dir = newRun(long, 'r2');
        r = await app(long, 'scope', dir);
        check('a long list is not taken whole by accident', r.code === 2 && /300 screens/.test(r.stderr) && /Shelves.*60/.test(r.stderr) && !existsSync(join(dir, 'scope.md')), r);
        r = await app(long, 'scope', dir, '--group', 'loans', '--group', 'Holds');
        const chosen = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')).app;
        check('it is reviewed by group', r.code === 0 && scopeOf(dir).length === 48, r);
        check('with what was chosen and what was left recorded', chosen.groups.join() === 'Loans,Holds' && chosen.left.length === 9 && chosen.listed === 300 && chosen.chosen === 48, chosen);
        check('scope.md says what was left out', /Left out.*252/.test(readFileSync(join(dir, 'scope.md'), 'utf8')));
        check('coverage wants the chosen groups, and says what was left', !missing(dir, ':in-scope').length && (await node(script('coverage.mjs'), [dir, '--stage', 'review'], { cwd: long.dir })).stdout.includes('252 of the app’s 300 screens were left out of this run'), (await node(script('coverage.mjs'), [dir, '--stage', 'review'], { cwd: long.dir })).stdout.slice(-400));
        r = await app(long, 'scope', dir, '--group', 'Nope');
        check('a group that is not there is refused, with the ones that are', r.code === 2 && /Loans/.test(r.stderr), r);
        dir = newRun(long, 'r3', { mode: 'fix' });
        check('a one-defect fix does not need the list', !missing(dir, 'app-list').length);
        r = await app(long, 'scope', dir, '--screen', 'loans-overdue');
        check('and can name its one screen', r.code === 0 && scopeOf(dir).map((s) => s.id).join() === 'loans-overdue', r);
        dir = newRun(long, 'r4');
        r = await app(long, 'scope', dir, '--all');
        check('or everything, when that is asked for', r.code === 0 && scopeOf(dir).length === 300, r);
        // ---- no app.json
        dir = newRun(none, 'r5');
        check('a project without app.json is reviewed as before', !missing(dir, 'app-list').length && missing(dir, 'scope').length === 1);
        r = await app(none, 'scope', dir);
        check('a guessed list is never taken for the app', r.code === 2 && /guess/.test(r.stderr), r);
    }
    finally {
        for (const x of all)
            x.remove();
    }
}
