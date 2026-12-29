// The board while the project's files change.
import { appendFileSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wait } from '../../scripts/lib/cdp-connect.mjs';
import { appJson, browser, gallery, project, serveApp } from './sample.mjs';
import { waitFor } from './board.mjs';
export default async function ({ check, ports }) {
    const p = project();
    const app = await serveApp(p.dir, ports.app);
    p.write('.loupe/app.json', appJson(app.url));
    let g, b;
    try {
        g = await gallery(p.loupe, ports.gallery);
        b = await browser(ports.cdp);
        const { js, until } = b;
        const inside = (re, ms) => waitFor(() => b.framed('document.body.innerText'), re, ms).then((t) => re.test(String(t)));
        const loads = () => app.state.hits.filter((h) => h === '/').length;
        await b.size(1440, 900);
        await b.open(`${g.base}/app#screen=loans-overdue&size=1280x640`);
        await inside(/Overdue/);
        await until(`seen !== null`);
        check('it says nothing while all is well', await js(`document.getElementById('live').textContent === ''`), await js(`document.getElementById('live').textContent`));
        await wait(1500);
        const before = loads();
        await wait(2200);
        check('nothing reloads while nothing changes', loads() === before, `${before} → ${loads()}`);
        // ---- a change
        await js(`document.getElementById('q').value = 'loans'; document.getElementById('q').dispatchEvent(new Event('input'))`);
        const t0 = Date.now();
        p.write('src/app.js', p.read('src/app.js').replace("'Orbital'", "'Orbital','The Bee Sting'"));
        check('a changed file reloads the screen', await inside(/The Bee Sting/, 6000), await b.framed('document.body.innerText'));
        const took = Date.now() - t0;
        check('within about two seconds', took < 2600, `${took} ms`);
        check('and keeps the place: screen, size, search', await js(`document.querySelector('#list [aria-current=true]').dataset.id === 'loans-overdue' && document.getElementById('size').value === '1280x640' && document.getElementById('q').value === 'loans' && document.querySelectorAll('#one iframe').length === 1`));
        check('it names the file and when', await js(`/src\\/app\\.js/.test(document.getElementById('live').textContent) && /\\d:\\d\\d/.test(document.getElementById('live').textContent)`), await js(`document.getElementById('live').textContent`));
        const when = new Date();
        utimesSync(join(p.dir, 'src/app.js'), when, when); // a time without parts of a millisecond, to set again below
        await wait(2500);
        const settled = loads();
        for (let i = 0; i < 12; i++) {
            appendFileSync(join(p.dir, 'src/app.css'), '\n');
            await wait(20);
        }
        for (const end = Date.now() + 8000; loads() === settled && Date.now() < end;)
            await wait(100);
        await wait(2600);
        check('a burst of saves is one or two reloads, not twelve', loads() - settled >= 1 && loads() - settled <= 2, `${loads() - settled}`);
        const quiet = loads();
        mkdirSync(join(p.dir, 'src/node_modules/x'), { recursive: true });
        writeFileSync(join(p.dir, 'src/node_modules/x/a.js'), '1');
        p.write('docs/other.md', 'x');
        p.write('.loupe/runs/r1/run.json', {});
        utimesSync(join(p.dir, 'src/app.js'), new Date(), when); // only read
        await wait(2200);
        check('files it does not watch, and files only read, reload nothing', loads() === quiet, loads() - quiet);
        // ---- the whole group keeps where it was scrolled to
        await b.open('about:blank');
        await b.open(`${g.base}/app#screen=shelves-all-everyday&view=group`);
        await until(`document.querySelectorAll('#grid iframe').length > 3`);
        await js(`document.getElementById('grid').scrollTo(0, 2000)`);
        await wait(600);
        p.write('src/app.js', p.read('src/app.js').replace('The Bee Sting', 'Clear'));
        check('a group reloads what is in view', await inside(/Clear/, 8000));
        await until(`!document.querySelector('#grid [data-old]')`);
        const kept = await js(`({ top: document.getElementById('grid').scrollTop, frames: document.querySelectorAll('#grid iframe').length })`);
        check('and stays scrolled, with one frame each', kept.top === 2000 && kept.frames < 30, kept);
        await js(`document.querySelector('#grid').scrollTop = 1500`);
        await wait(200);
        p.write('.loupe/app.json', appJson(app.url, { name: 'Fernwood' }));
        check('a new list keeps the group scrolled too', await until(`document.getElementById('name').textContent === 'Fernwood'`) && await js(`document.getElementById('grid').scrollTop`) === 1500, await js(`document.getElementById('grid').scrollTop`));
        // ---- the list itself
        await b.open('about:blank');
        await b.open(`${g.base}/app#screen=loans-overdue`);
        await inside(/Overdue/);
        const doc = appJson(app.url);
        doc.screens.unshift({ group: 'New', name: 'Just added', path: '#view=home&state=saved' });
        p.write('.loupe/app.json', doc);
        check('a changed app.json updates the list and keeps the screen', await until(`document.querySelector('#list [data-id="new-just-added"]') !== null`) && await js(`document.querySelector('#list [aria-current=true]').dataset.id === 'loans-overdue'`));
    }
    finally {
        await b?.close();
        g?.stop();
        await app.stop().catch(() => { });
        p.remove();
    }
}
