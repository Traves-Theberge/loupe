// The board at /app: the list, search, one screen, a whole group, sizes, and a link that remembers the place.
import { join } from 'node:path';
import { request } from 'node:http';
import { appJson, browser, gallery, project, serveApp } from './sample.mjs';
const raw = (port, path, headers) => new Promise((ok) => {
    const r = request({ port, host: '127.0.0.1', path, headers }, (res) => { res.resume(); ok(res.statusCode ?? 0); });
    r.on('error', () => ok(0));
    r.end();
});
export default async function ({ check, ports, shots }) {
    const p = project();
    const app = await serveApp(p.dir, ports.app);
    p.write('.loupe/app.json', appJson(app.url));
    let g, b;
    try {
        g = await gallery(p.loupe, ports.gallery);
        b = await browser(ports.cdp);
        const { js, until, click, type, key } = b;
        const names = () => js(`[...document.querySelectorAll('#list button[data-id]')].filter(e => e.offsetParent).map(e => e.dataset.id)`);
        await b.size(1440, 900);
        await b.open(`${g.base}/app`);
        check('the board opens with every screen in the list', await until(`document.querySelectorAll('#list button[data-id]').length === 300`));
        check('it names the app and counts its screens', await js(`document.querySelector('.brand').textContent.includes('Fernwood Library') && /300 screens/.test(document.getElementById('count').textContent)`));
        check('the first screen is open, in the running app', await until(`document.querySelector('#one iframe')?.src.endsWith('#view=home&state=everyday')`) && /Everyday/.test(String(await waitFor(() => b.framed('document.body.innerText'), /Everyday/))));
        check('it says which files the screen comes from', await js(`document.getElementById('about').textContent.includes('src/app.js')`));
        check('the board keeps review findings out of the app preview', await js(`!document.querySelector('#about .finding') && !document.getElementById('about').textContent.includes('Reviewed') && !document.getElementById('about').textContent.includes('open finding')`));
        if (shots)
            await b.shot(join(shots, 'board-1440x900.png'));
        await click('#next');
        check('Next opens the next screen', await until(`document.querySelector('#one iframe')?.src.endsWith('state=nothing-yet')`) && await js(`document.querySelector('#list [aria-current=true]').dataset.id`) === 'home-nothing-yet');
        await click('#prev');
        await click('#prev');
        check('Previous goes round to the last', await until(`document.querySelector('#one iframe')?.src.endsWith('view=dialogs&state=half-full')`));
        check('and the list shows where that is', await js(`(() => { const r = document.querySelector('#list [aria-current=true]').getBoundingClientRect(), l = document.getElementById('list').getBoundingClientRect(); return r.top >= l.top && r.bottom <= l.bottom })()`));
        await key('/', 'Slash', 191);
        check('/ goes to the search', await js(`document.activeElement.id === 'q'`));
        await type('overdue loans');
        check('search finds words in any order, across group and name', JSON.stringify(await names()) === '["loans-overdue"]', await names());
        await key('Enter', 'Enter', 13);
        check('Enter opens the first one found', await until(`document.querySelector('#one iframe')?.src.endsWith('view=loans&state=overdue')`));
        await js(`document.getElementById('q').select()`);
        await type('zebra');
        check('nothing found is said', await js(`/No screen/.test(document.getElementById('list').textContent)`));
        await js(`document.getElementById('q').value = ''; document.getElementById('q').dispatchEvent(new Event('input'))`);
        // ---- sizes, from the profile
        check('the sizes are the project’s', JSON.stringify(await js(`[...document.getElementById('size').options].map(o => o.value)`)) === JSON.stringify(['', '390x844', '768x1024', '1280x800', '1280x640', '1440x900']));
        await js(`(() => { const s = document.getElementById('size'); s.value = '390x844'; s.dispatchEvent(new Event('change')) })()`);
        check('a size is the app’s real width inside', await waitFor(() => b.framed('innerWidth'), 390) === 390);
        const frameBefore = await js(`document.querySelector('#one iframe').getBoundingClientRect().width`);
        for (let i = 0; i < 7; i++)
            await click('#zoom-in');
        check('Zoom in enlarges only the preview, and the viewport stays real', (await js(`document.querySelector('#one iframe').getBoundingClientRect().width`)) > frameBefore && await waitFor(() => b.framed('innerWidth'), 390) === 390);
        check('a zoomed preview can be panned in its own area', await js(`document.getElementById('one').scrollWidth > document.getElementById('one').clientWidth || document.getElementById('one').scrollHeight > document.getElementById('one').clientHeight`));
        check('zoom is shown and kept in the address', await js(`document.getElementById('zoom-value').textContent === '400%' && /zoom=400/.test(location.hash)`));
        const zoomPlace = await js('location.href');
        await b.open('about:blank');
        await b.open(zoomPlace);
        check('reopening the address restores the preview zoom', await until(`document.getElementById('zoom-value')?.textContent === '400%'`));
        await click('#zoom-fit');
        await js(`document.getElementById('one').dispatchEvent(new WheelEvent('wheel', { deltaY: -80, ctrlKey: true, bubbles: true, cancelable: true }))`);
        check('Ctrl+wheel zooms and 0 fits it again', (await js(`parseInt(document.getElementById('zoom-value').textContent) > 100`)) && await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true })), document.getElementById('zoom-value').textContent === '100%'`));
        // ---- the place is in the address
        const place = await js('location.href');
        check('the address holds the screen and the size', /loans-overdue/.test(place) && /390x844/.test(place), place);
        await b.open('about:blank');
        await b.open(place);
        check('and opens there again', await until(`document.querySelector('#list [aria-current=true]')?.dataset.id === 'loans-overdue' && document.getElementById('size').value === '390x844' && document.querySelector('#one iframe')?.src.endsWith('state=overdue')`));
        await click('#next');
        await js('history.back()');
        check('Back returns to the screen before', await until(`document.querySelector('#list [aria-current=true]').dataset.id === 'loans-overdue'`));
        // ---- a whole group of 60
        await b.open('about:blank');
        await b.open(`${g.base}/app#screen=shelves-all-everyday&view=group`);
        check('a whole group shows as a grid', await until(`document.querySelectorAll('#grid .card').length === 60`));
        check('group previews are not zoomed', await js(`document.getElementById('zoom-tools').hidden && !/zoom=/.test(location.hash)`));
        await until(`document.querySelectorAll('#grid iframe').length > 3`);
        const count = await js(`document.querySelectorAll('#grid iframe').length`);
        check('a grid of 60 loads only what is in view', count > 3 && count < 30, count);
        if (shots)
            await b.shot(join(shots, 'group-1440x900.png'));
        await js(`document.getElementById('grid').scrollTo(0, 1e6)`);
        check('scrolling loads the rest', await until(`!!document.querySelector('#grid .card:last-child iframe')`));
        check('and lets the first go', await until(`!document.querySelector('#grid .card:first-child iframe')`));
        await click('#grid .card:last-child button');
        check('a card opens its screen', await until(`!document.getElementById('one').hidden && document.querySelector('#one iframe')?.src.endsWith('view=shelves&state=children-keyboard-help')`));
        // ---- small windows
        for (const [w, h] of [[1440, 900], [1152, 900], [700, 900], [1280, 640], [390, 844]]) {
            await b.size(w, h);
            await b.open('about:blank');
            await b.open(`${g.base}/app#screen=loans-overdue`);
            await until(`document.querySelector('#one iframe')`);
            await waitFor(() => b.framed('document.body.innerText'), /Overdue/);
            const fit = await js(`({ wide: document.documentElement.scrollWidth <= innerWidth, tall: document.documentElement.scrollHeight <= innerHeight, frame: document.querySelector('#one').getBoundingClientRect().height, small: [...document.querySelectorAll('button,select,input,a')].filter(e => e.offsetParent && !e.closest('#list') && (() => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 })()).map(e => e.id || e.textContent) })`);
            check(`it fits ${w}x${h}, with room for the app`, fit.wide && fit.tall && fit.frame > h * 0.5 && !fit.small.length, fit);
            if (shots)
                await b.shot(join(shots, `board-${w}x${h}.png`));
        }
        check('on a phone the list is behind a button', !(await js(`!!document.getElementById('list').offsetParent`)));
        await click('#more');
        check('secondary board tools fold into More while zoom stays on the toolbar', await until(`document.getElementById('board-more').classList.contains('open') && !!document.getElementById('close-board-more').offsetParent && !!document.getElementById('more-size').offsetParent && !document.getElementById('size').offsetParent && !!document.getElementById('zoom-tools').offsetParent && !document.getElementById('more-zoom-in')`));
        await js(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.getElementById('zoom-in').click()`);
        check('board More stays open for outside clicks and direct zoom actions', await js(`document.getElementById('board-more').classList.contains('open') && document.getElementById('more').getAttribute('aria-expanded') === 'true'`));
        await click('#zoom-fit');
        await js(`document.getElementById('board-more').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
        check('Escape closes board More and returns focus', await js(`!document.getElementById('board-more').classList.contains('open') && document.activeElement.id === 'more'`));
        await click('#open-list');
        check('which opens it', await js(`!!document.getElementById('list').offsetParent && document.activeElement.id === 'q'`));
        if (shots)
            await b.shot(join(shots, 'list-390x844.png'));
        await click('#close-list');
        check('and Close goes back to the screen', await js(`!document.getElementById('list').offsetParent && !!document.getElementById('one').offsetParent`));
        await click('#open-list');
        await click('#list button[data-id="loans-due-today"]');
        check('and choosing a screen closes it', await until(`!document.getElementById('list').offsetParent && document.querySelector('#one iframe')?.src.endsWith('state=due-today')`));
        // ---- who may ask
        check('another Host is refused', await raw(ports.gallery, '/app/data.json', { host: 'evil.example' }) === 403 && await raw(ports.gallery, '/app', { host: `evil.example:${ports.gallery}` }) === 403);
        check('another Origin is refused', await raw(ports.gallery, '/app/data.json', { host: `127.0.0.1:${ports.gallery}`, origin: 'http://evil.example' }) === 403);
        check('nothing else of the project is served', (await Promise.all(['/app/package.json', '/app/..%2fpackage.json', '/app/src/app.js', '/app/playbook/..%2f..%2fpackage.json'].map((x) => raw(ports.gallery, x, { host: `127.0.0.1:${ports.gallery}` })))).every((s) => s === 404));
        check('the other pages link to the board', (await (await fetch(`${g.base}/runs`)).text()).includes('href="/app"'));
        // ---- what is wrong is said on the page
        p.write('.loupe/app.json', { ...appJson(app.url), url: 'https://example.org/' });
        await b.size(1440, 900);
        await b.open('about:blank');
        await b.open(`${g.base}/app`);
        check('a wrong app.json is explained on the board', await until(`/isn't on this computer/.test(document.getElementById('notice').innerText)`), await js(`document.getElementById('notice')?.innerText`));
        p.write('.loupe/app.json', appJson(app.url, { name: '<img src=x onerror=window.pwned=1>', screens: [{ group: '<b>g</b>', name: '<img src=x onerror=window.pwned=1>', path: '/' }] }));
        await b.open('about:blank');
        await b.open(`${g.base}/app`);
        check('names are text, never markup', await until(`document.querySelectorAll('#list button[data-id]').length === 1`) && await js(`!window.pwned && !document.querySelector('#list img, .brand img')`));
    }
    finally {
        await b?.close();
        g?.stop();
        await app.stop();
        p.remove();
    }
}
export async function waitFor(get, want, ms = 8000) {
    let v;
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 80))) {
        v = await get().catch(() => null);
        if (want instanceof RegExp ? want.test(String(v)) : v === want)
            return v;
    }
    return v;
}
