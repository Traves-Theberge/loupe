// Puts the web page together: node site/build.mjs [folder]. GitHub does it on each change to main.
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const here = import.meta.dirname
const repo = join(here, '..')
const out = resolve(process.argv[2] ?? join(repo, '_site'))

mkdirSync(join(out, 'assets'), { recursive: true })
for (const f of ['index.html', 'style.css', 'page.js']) {
  cpSync(join(here, f), join(out, f))
}
for (const f of ['logo.svg', 'social.jpg', 'fonts', 'readme']) {
  rmSync(join(out, 'assets', f), { recursive: true, force: true })
  cpSync(join(repo, 'assets', f), join(out, 'assets', f), { recursive: true })
}

// Each file's address changes with what is in it: browsers keep files for a while, and an old script on a new page breaks it.
const page = join(out, 'index.html')
writeFileSync(
  page,
  readFileSync(page, 'utf8').replace(
    /(?<=(?:src|srcset|href)=")(style\.css|page\.js|assets\/readme\/[\w-]+\.png)(?=")/g,
    (f: string) => `${f}?v=${createHash('sha256').update(readFileSync(join(out, f))).digest('hex').slice(0, 10)}`,
  ),
)
console.log(out)
