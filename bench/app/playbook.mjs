// The playbook: documents escaped then rendered, an API file as operations, journeys, checks as text.
import { join } from 'node:path';
import { markdown, operations } from '../../scripts/lib/app-docs.mjs';
import { API, appJson, browser, DOC, gallery, project, serveApp } from './sample.mjs';
export default async function ({ check, ports, shots }) {
    // ---- Markdown, on its own
    const md = (t) => markdown(t).trim();
    check('markup in a document is shown, not run', md('a <script>x</script> <b onclick="y">b</b>') === '<p>a &lt;script&gt;x&lt;/script&gt; &lt;b onclick=&quot;y&quot;&gt;b&lt;/b&gt;</p>', md('a <script>x</script> <b onclick="y">b</b>'));
    check('headings, bold, italic, code', md('## A **b** *c* `d<`') === '<h3 id="a-b-c-d">A <strong>b</strong> <em>c</em> <code>d&lt;</code></h3>', md('## A **b** *c* `d<`'));
    check('code keeps its stars and links', md('`**x** [a](b)`') === '<p><code>**x** [a](b)</code></p>', md('`**x** [a](b)`'));
    check('only web links are links', !/href/.test(md('[a](javascript:alert(1)) [b](data:text/html,x) [c](vbscript:x) [d](JaVaScRiPt:x)')) && /href="https:\/\/example.org\/a\?b=1&amp;c=2"/.test(md('[s](https://example.org/a?b=1&c=2)')), md('[a](javascript:alert(1))'));
    check('a link cannot leave its quotes', !/onmouseover="/.test(md('[a](https://x.org/"onmouseover="alert(1))')), md('[a](https://x.org/"onmouseover="alert(1))'));
    check('tables', /<table>.*<th>Control<\/th>.*<td><code>POST \/loans<\/code><\/td>/s.test(md(DOC)));
    check('nested and numbered lists', /<li>one\s*<ul>\s*<li>inside one<\/li>\s*<\/ul>\s*<\/li>/.test(md(DOC)) && /<ol>\s*<li>first<\/li>/.test(md(DOC)), md(DOC));
    check('a code block is left as written', /<pre><code>if \(a &lt; b\) go\(\)\n?<\/code><\/pre>/.test(md(DOC)));
    const t0 = Date.now();
    markdown('*'.repeat(50000));
    markdown('[a]('.repeat(20000));
    markdown('`'.repeat(50000));
    markdown('| '.repeat(20000));
    markdown('> '.repeat(5000) + 'x');
    markdown('  '.repeat(3000) + '- x\n'.repeat(3000));
    check('a hostile document cannot stall it', Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
    // ---- OpenAPI, YAML and JSON
    const ops = operations(API);
    check('an API file is a list of its operations', JSON.stringify(ops?.map((o) => `${o.method} ${o.path}`)) === '["GET /books","POST /books","DELETE /books/{id}"]', ops);
    check('with what each does', Boolean(ops && ops[0].summary === 'List the books' && ops[1].summary === 'addBook' && ops[2].summary === 'Remove a <book>' && ops[2].deprecated === true), ops);
    const asJson = operations(JSON.stringify({ openapi: '3.0.0', paths: { '/a': { parameters: [], get: { summary: 'A' }, 'x-thing': {} } } }));
    check('the same from JSON', asJson?.length === 1 && asJson[0].summary === 'A', asJson);
    check('folded summaries, tabs and comments', operations('swagger: "2.0" # v2\npaths:   # all\n  /a:  # one\n    get: # g\n      summary: >-\n        Long\n        words\n      tags:\n        - x\n    # done\n')?.at(0)?.summary === 'Long words', operations('swagger: "2.0"\npaths:\n  /a:\n    get:\n      summary: >-\n        Long\n        words\n'));
    check('any other YAML is not an API', operations('a: 1\npaths:\n  /x: y\n') === null);
    // ---- the pages
    const p = project();
    const app = await serveApp(p.dir, ports.app);
    p.write('.loupe/app.json', appJson(app.url, { playbook: [...appJson('').playbook, { title: 'Gone', file: 'docs/gone.md' }, { title: 'Notes', file: 'docs/notes.txt' }] }));
    p.write('docs/notes.txt', 'plain <i>notes</i>');
    p.write('docs/secret.md', 'secret');
    let g, b;
    try {
        g = await gallery(p.loupe, ports.gallery);
        b = await browser(ports.cdp);
        const { js, until } = b;
        const get = (path) => fetch(g.base + path).then(async (r) => ({ code: r.status, text: await r.text() }));
        await b.size(1440, 900);
        await b.open(`${g.base}/app`);
        await until(`document.querySelector('#one iframe')`);
        check('the board leads to the playbook', await js(`document.getElementById('playbook').getAttribute('href')`) === '/app/playbook');
        await b.open(`${g.base}/app/playbook`);
        const text = () => js(`document.querySelector('main').innerText`);
        const t = await text();
        check('it lists the design system, journeys, documents and checks', ['Design system', 'Borrow a book', 'Press Borrow', 'Every control and what it calls', 'The API', './sweep.sh'].every((x) => t.includes(x)), t);
        check('a check is text to copy, never something that runs', /copy/i.test(await js(`document.querySelector('.check button').textContent`)) && !(await js(`document.querySelector('form')`)));
        check('a journey starts on the board', await js(`document.querySelector('.journey a').getAttribute('href')`) === '/app#screen=shelves-all-everyday', await js(`document.querySelector('.journey a').getAttribute('href')`));
        check('the design system opens from the app’s own address', await js(`document.querySelector('.system a').href`) === `${app.url}system.html`);
        if (shots)
            await b.shot(join(shots, 'playbook-1440x900.png'));
        await b.open(`${g.base}/app/playbook/1`);
        check('a document opens, rendered and harmless', await js(`!window.pwned && !!document.querySelector('main table') && document.querySelector('main').innerText.includes('<script>window.pwned=1</script>')`));
        check('a link to another listed document goes there; a trap is text', await js(`[...document.querySelectorAll('main .doc a')].map(a => a.getAttribute('href')).join(' ')`) === '/app/playbook/2 https://example.org/a?b=1&c=2', await js(`[...document.querySelectorAll('main .doc a')].map(a => a.getAttribute('href')).join(' ')`));
        if (shots)
            await b.shot(join(shots, 'document-1440x900.png'));
        await b.open(`${g.base}/app/playbook/2`);
        check('the API opens as a list of operations', await js(`document.querySelectorAll('main .ops tbody tr').length === 3 && document.querySelector('main .ops').innerText.includes('Remove a <book>')`));
        if (shots)
            await b.shot(join(shots, 'api-1440x900.png'));
        for (const path of ['/app/playbook', '/app/playbook/2']) {
            await b.size(390, 844);
            await b.open(`${g.base}${path}`);
            check(`${path} fits a phone`, await js(`document.documentElement.scrollWidth <= innerWidth`), await js(`document.documentElement.scrollWidth`));
        }
        check('a document that is not there says so', /isn.t there/.test((await get('/app/playbook/3')).text) && (await get('/app/playbook/3')).code === 404);
        check('any other text is shown as it is', (await get('/app/playbook/4')).text.includes('plain &lt;i&gt;notes&lt;/i&gt;'));
        check('only listed documents are served', (await Promise.all(['/app/playbook/5', '/app/playbook/0', '/app/playbook/docs/secret.md', '/app/playbook/..%2F..%2Fpackage.json'].map(get))).every((r) => r.code === 404 && !r.text.includes('secret')));
        p.write('docs/controls.md', '# Rewritten');
        check('a document is read fresh each time', (await get('/app/playbook/1')).text.includes('Rewritten'));
        p.write('.loupe/app.json', (() => { const { system, playbook, journeys, checks, ...d } = appJson(app.url); return d; })());
        p.write('.loupe/system.md', '# Tokens we have');
        check('without a design system of its own, the one Loupe learned', /Loupe learned|system\.md/.test((await get('/app/playbook')).text) && (await get('/app/playbook/system')).text.includes('Tokens we have'));
        check('an empty playbook says how to fill it', /playbook/.test((await get('/app/playbook')).text) && /app\.json/.test((await get('/app/playbook')).text));
    }
    finally {
        await b?.close();
        g?.stop();
        await app.stop();
        p.remove();
    }
}
