// Loupe's findings on the screens they belong to, and back again.
import { join } from 'node:path';
import { wait } from '../../scripts/lib/cdp-connect.mjs';
import { reviewsOf } from '../../scripts/lib/app-findings.mjs';
import { readApp } from '../../scripts/lib/app-list.mjs';
import { appJson, browser, gallery, project, serveApp } from './sample.mjs';
const finding = (id, screen, severity = 'medium', status = 'open') => ({
    id, screen, viewport: '1440x900', axis: 'layout', severity, status, title: `${id} on ${screen}`, detail: 'd', selector: 'h1', fix: 'f', evidence: { rubric: 'L2' },
});
export default async function ({ check, ports, shots }) {
    const p = project();
    const app = await serveApp(p.dir, ports.app);
    p.write('.loupe/app.json', appJson(app.url));
    const run = (id, more, screens, findings) => {
        p.write(`.loupe/runs/${id}/run.json`, { run: id, mode: 'audit', request: id, stage: 'done', ...more });
        p.write(`.loupe/runs/${id}/findings.json`, { run: id, mode: 'audit', screens, findings });
    };
    const screens = (...ids) => ids.map((id) => ({ id, name: id }));
    run('20261201-0900-first', { updated: '2026-12-01T10:00:00Z' }, screens('home-loading', 'loans-overdue', 'holds-saved'), [finding('F1', 'loans-overdue', 'high'), finding('F2', 'loans-overdue'), finding('F3', 'holds-saved')]);
    run('20261210-0900-second', { updated: '2026-12-10T10:00:00Z' }, screens('loans-overdue'), [finding('F1', 'loans-overdue', 'low'), finding('F2', 'loans-overdue', 'high', 'fixed'), finding('F3', 'loans-overdue', 'medium', 'declined'), finding('F4', 'loans-overdue', 'medium'), finding('F5', 'loans-overdue', 'high', 'approved')]);
    p.write('.loupe/runs/20261210-0900-second/feedback.json', { verdicts: { F4: { decision: 'deny' }, F5: { decision: 'approve' } }, marks: [] });
    run('20261212-0900-one-fix', { mode: 'fix', updated: '2026-12-12T10:00:00Z' }, screens('loans-overdue'), [finding('F1', 'loans-overdue', 'medium')]);
    run('20261213-0900-old-names', { updated: '2026-12-13T10:00:00Z' }, [{ id: 'reports', name: 'Reports', route: '#view=reports&state=everyday' }, { id: 'elsewhere', name: 'x', route: '/not-listed' }], [finding('F1', 'reports', 'low'), finding('F2', 'elsewhere')]);
    p.write('.loupe/runs/20261214-0900-half/run.json', { run: 'half', stage: 'review' });
    p.write('.loupe/runs/20261215-0900-torn/findings.json', '{ "screens": [');
    let g, b;
    try {
        const got = reviewsOf(p.loupe, readApp(p.dir));
        const of = (id) => got.get(id);
        check('a screen shows the open findings of its newest review', JSON.stringify(of('loans-overdue')?.open.map((f) => `${f.run.slice(9, 14)}${f.run.slice(14)}:${f.id}`)) === JSON.stringify(['0900-second:F5', '0900-one-fix:F1', '0900-second:F1']), of('loans-overdue'));
        check('fixed, declined and denied ones are not open', Boolean(of('loans-overdue') && !of('loans-overdue').open.some((f) => ['F2', 'F3', 'F4'].includes(f.id) && /second/.test(f.run))));
        check('and when it was last reviewed', Boolean(of('loans-overdue')?.at?.startsWith('2026-12-12') && of('home-loading')?.at?.startsWith('2026-12-01')));
        check('a reviewed screen with nothing found says so', of('home-loading')?.open.length === 0);
        check('a screen reviewed under another name is found by its address', of('reports-everyday')?.open.length === 1, of('reports-everyday'));
        check('a screen never reviewed has nothing', !of('rooms-saved'));
        g = await gallery(p.loupe, ports.gallery);
        b = await browser(ports.cdp);
        const { js, until, click } = b;
        await b.size(1440, 900);
        await b.open(`${g.base}/app#screen=loans-overdue`);
        await until(`document.querySelectorAll('#list button[data-id]').length === 300`);
        const badge = (id) => js(`document.querySelector('#list [data-id="${id}"] .found')?.textContent ?? ''`);
        check('the list counts open findings', await badge('loans-overdue') === '3' && await badge('home-loading') === '' && await badge('holds-saved') === '1', await badge('loans-overdue'));
        check('and says it in words for a screen reader', /3 open findings/.test(await js(`document.querySelector('#list [data-id="loans-overdue"]').getAttribute('aria-label') ?? ''`)));
        const about = () => js(`document.getElementById('about').innerText`);
        check('the app preview stays clear of its findings and review date', !/F5 on loans-overdue|Reviewed/i.test(await about()), await about());
        if (shots)
            await b.shot(join(shots, 'findings-1440x900.png'));
        await click('#list [data-id="loans-saved"]');
        check('an unreviewed screen stays as clean as a reviewed one', !/Not reviewed yet|open finding|F\d on loans/i.test(await about()), await about());
        await b.open(`${g.base}/run/20261210-0900-second/#F5`);
        check('a finding opens in its run', /\/run\/20261210-0900-second\//.test(await js('location.pathname')) && await js('location.hash') === '#F5', await js('location.href'));
        check('and leads back to its screen', await js(`document.querySelector('#F5 a.on-board')?.getAttribute('href')`) === '/app#screen=loans-overdue', await js(`document.querySelector('#F5')?.innerText`));
        await b.open(`${g.base}/run/20261213-0900-old-names/`);
        check('a run with other names leads back by address; an unlisted screen has no link', await js(`document.querySelector('#F1 a.on-board')?.getAttribute('href')`) === '/app#screen=reports-everyday' && await js(`!document.querySelector('#F2 a.on-board')`));
        // ---- a whole group
        await b.open(`${g.base}/app#screen=loans-overdue&view=group`);
        const card = (name) => `[...document.querySelectorAll('#grid .card')].find((c) => c.querySelector('.n').textContent === '${name}')`;
        await until(`!!${card('Overdue')}`);
        check('the grid counts them too, with the worst one’s colour', await js(`${card('Overdue')}.querySelector('.found.high')?.textContent`) === '3' && await js(`!${card('Saved')}.querySelector('.found')`), await js(`${card('Overdue')}?.innerText`));
        check('and opens at the screen it was opened from', await js(`(() => { const c = ${card('Overdue')}.getBoundingClientRect(), g = document.getElementById('grid').getBoundingClientRect(); return c.top >= g.top && c.bottom <= g.bottom })()`));
        check('in words for a screen reader', await js(`${card('Overdue')}.querySelector('button').getAttribute('aria-label')`) === 'Overdue, 3 open findings');
        if (shots)
            await b.shot(join(shots, 'grid-findings-1440x900.png'));
        for (let n = -1; n !== app.state.hits.length;) {
            n = app.state.hits.length;
            await wait(1200);
        } // the cards in view have loaded
        const before = app.state.hits.length;
        p.write('.loupe/runs/20261215-1000-more/findings.json', { run: 'm', screens: screens('loans-saved'), findings: [finding('F1', 'loans-saved', 'low')] });
        check('and a new one appears there without loading the app again', await until(`${card('Saved')}.querySelector('.found')?.textContent === '1'`, 6000) && app.state.hits.length === before, `${app.state.hits.length - before} loads`);
        await b.open(`${g.base}/app#screen=holds-saved`);
        await until(`document.querySelectorAll('#list button[data-id]').length === 300`);
        const loads = app.state.hits.length;
        p.write('.loupe/runs/20261216-0900-new/findings.json', { run: 'n', screens: screens('holds-saved'), findings: [finding('F1', 'holds-saved', 'high'), finding('F2', 'holds-saved')] });
        check('new findings appear while the board is open', await until(`document.querySelector('#list [data-id="holds-saved"] .found')?.textContent === '2'`, 6000), await badge('holds-saved'));
        check('without loading the app again', app.state.hits.length === loads, `${app.state.hits.length - loads}`);
        for (const [w, h] of [[390, 844], [1280, 640]]) {
            await b.size(w, h);
            await b.open('about:blank');
            await b.open(`${g.base}/app#screen=loans-overdue`);
            await until(`document.getElementById('about')?.textContent.includes('Loans')`);
            const clean = await js(`!document.getElementById('about').textContent.match(/F[0-9]|Reviewed|open finding/)`);
            const room = await js(`({ wide: document.documentElement.scrollWidth <= innerWidth, one: document.getElementById('one').getBoundingClientRect().height })`);
            check(`findings do not crowd the app at ${w}x${h}`, clean && room.wide && room.one > h * 0.5, { clean, room });
        }
    }
    finally {
        await b?.close();
        g?.stop();
        await app.stop();
        p.remove();
    }
}
