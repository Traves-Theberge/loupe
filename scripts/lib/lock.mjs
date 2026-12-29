// Loupe — one process at a time. Loupe runs in several projects at once and they share
// small lists in the temp folder; an unlocked read-change-write drops the others' entries.
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
const HELD = 5000;
const DEAD = 10000;
/** Run `change` while holding `<file>.lock`; throws when another process keeps it for 5 s. */
export function withLock(file, change) {
    const lock = `${file}.lock`;
    mkdirSync(dirname(file), { recursive: true });
    for (const end = Date.now() + HELD;;) {
        try {
            mkdirSync(lock);
            break;
        }
        catch (e) {
            let age = 0;
            try {
                age = Date.now() - statSync(lock).mtimeMs;
            }
            catch { }
            if (age > DEAD) {
                // left by a process that died
                try {
                    rmdirSync(lock);
                }
                catch { }
            }
            else if (Date.now() > end) {
                const code = e?.code;
                throw new Error(`${lock} is held by another Loupe process (${code})`);
            }
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
        }
    }
    try {
        return change();
    }
    finally {
        try {
            rmdirSync(lock);
        }
        catch { }
    }
}
