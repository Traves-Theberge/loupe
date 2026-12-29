// Loupe — bench for an update: the gallery of an older Loupe goes on after its tab is closed, so
// the new one takes its place; one of the same version is used again.   node bench/update.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { later } from '../scripts/gallery.mjs';
import { freePort } from '../scripts/lib/quiet-tab.mjs';
let bad = 0;
const check = (name, ok, got) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || got === undefined ? '' : ` — ${JSON.stringify(got)}`}`);
    if (!ok)
        bad++;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
check('versions are compared by number', later('0.25.0', '0.24.9') &&
    later('0.10.0', '0.9.9') &&
    later('0.25.0', undefined) &&
    !later('0.25.0', '0.25.0') &&
    !later('0.24.0', '0.25.0'));
const dir = mkdtempSync(join(tmpdir(), 'loupe-update-'));
const root = join(dir, '.loupe');
const running = [];
mkdirSync(root);
const start = (args, env = {}) => {
    const c = spawn(process.execPath, args, {
        env: { ...process.env, ORCA_CLI_COMMAND: '', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    c.said = '';
    for (const s of [c.stdout, c.stderr]) {
        s?.on('data', (d) => {
            c.said += String(d);
        });
    }
    running.push(c);
    return c;
};
const said = async (c, re) => {
    for (let i = 0; i < 160 && !re.test(c.said); i++)
        await wait(50);
    return re.test(c.said);
};
const status = (port) => fetch(`http://127.0.0.1:${port}/__status`)
    .then((r) => r.json())
    .catch(() => null);
const gallery = (port) => start([join(import.meta.dirname, '..', 'scripts', 'gallery.mjs'), root, '--port', String(port), '--standalone', '--no-open']);
/** An older gallery, as far as the new one can tell. */
const old = (port, at, version) => start([
    '-e',
    `require('http').createServer((q,r)=>r.end(JSON.stringify({mode:'standalone',root:${JSON.stringify(at)},pid:process.pid,version:${JSON.stringify(version)}}))).listen(${port},'127.0.0.1',()=>console.log('up'))`,
]);
try {
    for (const [name, version] of [
        ['one from before versions were told', undefined],
        ['an older one', '0.1.0'],
    ]) {
        const port = await freePort();
        const was = old(port, root, version);
        await said(was, /up/);
        const now = gallery(port);
        check(`${name} makes room`, (await said(now, /loupe gallery:/)) &&
            (await status(port))?.pid === now.pid &&
            (was.exitCode !== null || was.signalCode !== null), now.said);
        const again = gallery(port);
        check('the same version is used again', (await said(again, /already running/)) && (await status(port))?.pid === now.pid, again.said);
    }
    const port = await freePort();
    const newer = old(port, root, '99.0.0');
    await said(newer, /up/);
    check('a newer one stays', (await said(gallery(port), /already running/)) && newer.exitCode === null && newer.signalCode === null);
    const other = await freePort();
    const foreign = old(other, join(dir, 'else', '.loupe'), '0.1.0');
    await said(foreign, /up/);
    check("another project's stays", (await said(gallery(other), /another project/)) && foreign.exitCode === null && foreign.signalCode === null);
}
finally {
    for (const c of running)
        c.kill();
    await wait(200);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
