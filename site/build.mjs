// Puts the web page together: node site/build.mjs [folder]. GitHub does it on each change to main.
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
const here = import.meta.dirname, repo = join(here, '..'), out = resolve(process.argv[2] ?? join(repo, '_site'))
mkdirSync(join(out, 'assets'), { recursive: true })
for (const f of ['index.html', 'style.css', 'page.js']) cpSync(join(here, f), join(out, f))
for (const f of ['logo.svg', 'social.jpg', 'fonts', 'readme']) { rmSync(join(out, 'assets', f), { recursive: true, force: true }); cpSync(join(repo, 'assets', f), join(out, 'assets', f), { recursive: true }) }
console.log(out)
