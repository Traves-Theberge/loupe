#!/usr/bin/env node
// Loupe — a clean picture of every screen of the app, and of everything that opens inside it.
//
//   node scripts/screens.mjs [project] [--group <name>]… [--screen <id>]… [--all] [--sizes 1440x900,390x844]
//                            [--flat] [--depth 2] [--max 24] [--follow] [--port N]
//
// The screens are those of .loupe/app.json (else a guess from the routes, and then the pages it
// links to as well; --follow does that with a list too). On each, at each size, it presses what
// opens something — menus, tabs, dialogs, sections, "Add…", "Edit", "Next" — and takes a picture
// of what came up, then of what opens inside that (--depth). --flat takes the screens alone.
// Nothing is drawn on the pictures: no marks, numbers or outlines.
//
// They go to .loupe/screens/<group>/<screen>[--<what was pressed>]-<width>.png, with
// index.html to look through them and screens.json; the app board shows them as Pictures.
// A second run replaces the pictures of the screens it takes, and leaves the others.
//
// Safe by design: it uses a browser of its own, closed afterwards; while it presses, requests
// that would change something on the server are stopped; what the click guard refuses (Save,
// Delete, Send, Pay… and the profile's safety.never) and submit buttons are never pressed, and
// are listed as not opened. What an app sends over a socket it can't stop.
// --port N uses a browser that already runs, for an app behind a sign-in: in a tab of its own,
// pressing only what says it opens something (aria-haspopup, aria-expanded, tabs, details).
//
// Over 40 screens it needs --group, --screen or --all. Exit 1 when a screen failed, 2 on usage.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { args, captureSizes, helpOrUsage, loadProfile, main, neverPattern, parseSize, profileNever, readLaunched, requireNode22, sizeKey, usageError, wait, writeFile, writeJson } from './lib/cdp-connect.mjs'
import { groupsOf, loadApp, probe, resolveScreens } from './lib/app-list.mjs'
import { picturesPage } from './lib/app-pictures.mjs'
import { cdp, freePort, tab, visit } from './lib/quiet-tab.mjs'

const usage = 'usage: screens.mjs [project] [--group <name>]… [--screen <id>]… [--all] [--sizes WxH,…] [--flat] [--depth 2] [--max 24] [--follow] [--port N]'
const LONG = 40, PAGES = 60
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const slug = (t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '') || createHash('sha1').update(t).digest('hex').slice(0, 6)
const readJson = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')) } catch { return null } }

// ------------------------------------------------------------------ the run
const every = (a, name) => { const out = []; for (let v; (v = a.flag(name, undefined)) !== undefined;) out.push(v); return out }
/** One address for all of a kind: /members/12 and /members/13 are one screen. */
const shapeOf = (url) => { const u = new URL(url); return (u.pathname.replace(/\/(\d+|[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{16,})(?=\/|$)/gi, '/:id').replace(/\/$/, '') || '/') + (/^#!?\//.test(u.hash) ? u.hash.replace(/\/(\d+|[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{16,})(?=\/|$)/gi, '/:id') : '') }

await main(async () => {
  requireNode22()
  const a = args()
  helpOrUsage(a, usage)
  const groups = every(a, 'group'), ids = every(a, 'screen'), all = a.has('all'), flat = a.has('flat'), follow = a.has('follow')
  const depth = flat ? 0 : Number(a.flag('depth', 2)), max = Number(a.flag('max', 24)), asked = a.flag('port', ''), sizeList = a.flag('sizes', '')
  const odd = a.argv.find((x) => x.startsWith('--'))
  if (odd || a.argv.length > 1) usageError(usage, `unknown option ${odd ?? a.argv[1]}`)
  if (![depth, max].every((n) => Number.isInteger(n) && n >= 0) || (asked && !Number(asked))) usageError(usage, '--depth, --max and --port are whole numbers')
  const project = resolve(a.argv[0] ?? '.')
  if (!existsSync(project)) usageError(usage, `no such folder: ${project}`)
  const profile = loadProfile(project), sizes = sizeList ? sizeList.split(',') : [...new Set(captureSizes(profile))]
  if (!sizes.every(parseSize)) usageError(usage, `--sizes are like 1440x900,390x844 (got ${sizeList})`)

  let app = await loadApp(project)
  if (app.screensFrom && app.pending && !app.errors.length) app = await resolveScreens(project)
  if (app.errors.length) { for (const e of app.errors) console.log(`error    ${e.code}: ${e.message}`); process.exitCode = 1; return }
  const names = groupsOf(app.screens).map((g) => g.name), strange = [...groups.filter((g) => !names.some((n) => n.toLowerCase() === g.toLowerCase())), ...ids.filter((i) => !app.screens.some((s) => s.id === i))]
  if (strange.length) usageError(usage, `not in the list: ${strange.join(', ')}. Its groups: ${names.join(', ')}`)
  const part = groups.length || ids.length
  let stopped = 0
  let chosen = app.screens.filter((s) => !part || groups.some((g) => g.toLowerCase() === s.group.toLowerCase()) || ids.includes(s.id))
  if (!part && !all && chosen.length > LONG) usageError(usage, `${plural(chosen.length, 'screen')} take a while. Choose with --group, or --all:\n${groupsOf(app.screens).map((g) => `  ${g.name}  ${g.screens.length}`).join('\n')}`)
  const up = await probe(app.url, 8000)
  if (!up.ok && up.code === 'not-running') { console.log(`${up.message}${app.start ? ` Start it with: ${app.start}` : ''}`); process.exitCode = 1; return }

  const rules = { never: neverPattern(profile), own: profileNever(profile), depth, max }, risky = new RegExp(`\\b(${rules.never})\\b`, 'i')
  const crawl = follow || (app.guessed && !part)
  const seen = new Set(app.screens.map((s) => shapeOf(s.url))), unlisted = new Map(), found = new Map(), failed = [], began = Date.now()
  const port = asked ? Number(asked) : await freePort()
  const tabs = []
  try {
    if (!asked) {
      const started = await cdp(port, 'launch', 'about:blank', '--headless')
      if (started.code) throw new Error(`Loupe couldn't start its browser: ${started.err.trim().split('\n')[0]}`)
    }
    const jobs = chosen.flatMap((s) => sizes.map((size) => ({ s, size })))
    // Stopped partway: the screens begun are finished and everything taken is kept.
    const stop = () => { stopped ||= jobs.splice(0).length }
    process.once('SIGINT', stop).once('SIGTERM', stop)
    let working = 0
    const work = async (n) => {
      const t = await tab(port, n, { own: !asked })
      tabs.push(t)
      for (;;) {
        const job = jobs.shift()
        // Another tab may still find a page.
        if (!job) { if (!working) return; await wait(100); continue }
        working++
        const { s, size } = job
        try {
          let got
          // Once more: a busy computer or a page that reloaded itself.
          try { got = await visit(t, s, size, rules) } catch (e) { if (/CONNECTION_REFUSED/.test(e.message)) throw e; got = await visit(t, s, size, rules) }
          found.set(`${s.id} ${size}`, got)
          for (const l of [...got.links, ...[...got.elsewhere].map((u) => `${u}\n`)]) {
            const [url, label] = l.split('\n'), shape = shapeOf(url)
            if (new URL(url).origin !== new URL(app.url).origin || seen.has(shape) || risky.test(label) || risky.test(shape.replace(/[-_/]/g, ' ')) || /\.(pdf|zip|png|jpe?g|svg|csv|xml|json|txt)$/i.test(shape)) continue
            seen.add(shape)
            unlisted.set(shape, label)
            if (!crawl || chosen.length >= PAGES) continue
            unlisted.delete(shape)
            const more = { id: `linked-${slug(shape)}-${createHash('sha1').update(shape).digest('hex').slice(0, 4)}`, group: 'Linked pages', name: label || shape, url, files: [] }
            chosen.push(more)
            jobs.push(...sizes.map((x) => ({ s: more, size: x })))
          }
          console.log(`${s.group} › ${s.name}  ${size}  ${got.inside.length ? `and ${got.inside.length} inside` : ''}`.trimEnd())
        } catch (e) {
          // The app has gone: the rest would fail one by one.
          if (/CONNECTION_REFUSED/.test(e.message)) for (const j of jobs.splice(0)) failed.push({ id: j.s.id, size: j.size, why: 'the app stopped answering' })
          failed.push({ id: s.id, size, why: String(e.message).split('\n')[0] }); console.log(`failed   ${s.group} › ${s.name}  ${size}: ${String(e.message).split('\n')[0]}`) } finally { working-- }
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, chosen.length * sizes.length) }, (_, n) => work(n)))
  } finally {
    await Promise.all(tabs.map((t) => t.end()))
    if (!asked) {
      const mine = readLaunched().find((b) => Number(b.port) === port)
      await cdp(port, 'close')
      if (mine?.profile) try { rmSync(mine.profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) } catch {}
    }
  }

  // ---- written down. Pictures of other screens stay; those of screens no longer listed go.
  const out = join(project, '.loupe', 'screens'), old = readJson(join(out, 'screens.json')), taken = new Set(chosen.filter((s) => sizes.some((z) => found.has(`${s.id} ${z}`))).map((s) => s.id))
  const before = new Map((old?.screens ?? []).map((s) => [s.id, s]))
  const stays = (s) => !taken.has(s.id) && (part || failed.some((f) => f.id === s.id)) && (app.screens.some((x) => x.id === s.id) || s.group === 'Linked pages')
  const kept = (old?.screens ?? []).filter(stays)
  const filesOf = (s) => [s.pictures, ...(s.inside ?? []).map((i) => i.pictures)].flatMap((p) => Object.values(p ?? {}))
  // Other sizes of a screen taken now stay when only some sizes were asked for, and what opens inside it with --flat.
  const other = (p) => Object.fromEntries(Object.entries(p ?? {}).filter(([z]) => sizeList && !sizes.includes(z)))
  const carried = (id) => { const s = before.get(id); return { pictures: other(s?.pictures), inside: (s?.inside ?? []).map((i) => ({ ...i, pictures: flat ? i.pictures : other(i.pictures) })).filter((i) => Object.keys(i.pictures ?? {}).length) } }
  const staying = new Set([...kept.flatMap(filesOf), ...[...taken].flatMap((id) => filesOf(carried(id)))])
  for (const f of (old?.screens ?? []).flatMap(filesOf)) if (!staying.has(f) && /^[\w-]+\/[\w-]+\.png$/.test(f)) rmSync(join(out, f), { force: true })
  const used = new Set(staying), key = (z) => sizeKey(z, sizes)
  const put = (group, name, size, picture) => {
    let file = `${slug(group)}/${name}-${key(size)}.png`
    for (let n = 2; used.has(file); n++) file = `${slug(group)}/${name}-${n}-${key(size)}.png`
    used.add(file)
    writeFile(join(out, file), picture)
    return file
  }
  const counts = { inside: 0, pictures: 0 }
  const fresh = chosen.filter((s) => taken.has(s.id)).map((s) => {
    const doc = { id: s.id, group: s.group, name: s.name, url: s.url, pictures: {}, inside: [], notOpened: [] }, inside = new Map(), no = new Map()
    for (const size of sizes) {
      const got = found.get(`${s.id} ${size}`)
      if (!got) continue
      doc.pictures[size] = put(s.group, slug(s.name), size, got.picture)
      for (const i of got.inside) {
        const id = i.path.join('\n')
        if (!inside.has(id)) inside.set(id, { name: i.path.join(' › '), path: i.path, kind: i.kind, pictures: {} })
        inside.get(id).pictures[size] = put(s.group, `${slug(s.name)}--${i.path.map(slug).join('--')}`, size, i.picture)
      }
      for (const [label, why] of got.refused) no.set(label, why)
      if (got.full) doc.more = true
    }
    const was = carried(s.id)
    counts.inside += inside.size; counts.pictures += filesOf({ ...doc, inside: [...inside.values()] }).length
    doc.pictures = { ...was.pictures, ...doc.pictures }
    for (const i of was.inside) { const id = i.path.join('\n'), now = inside.get(id); if (now) now.pictures = { ...i.pictures, ...now.pictures }; else inside.set(id, i) }
    doc.inside = [...inside.values()]
    doc.notOpened = [...no].map(([label, why]) => ({ label, why }))
    return doc
  })
  const order = new Map([...app.screens, ...chosen].map((s, i) => [s.id, i]))
  const screens = [...kept, ...fresh].sort((x, y) => (order.get(x.id) ?? 1e6) - (order.get(y.id) ?? 1e6))
  const doc = { name: app.name, at: new Date().toISOString(), sizes: [...new Set([...sizes, ...(old?.sizes ?? [])])].filter((z, _, all) => sizes.includes(z) || [...kept, ...fresh].some((s) => z in (s.pictures ?? {}))), guessed: app.guessed, screens, notListed: [...unlisted].map(([path, label]) => ({ path, label })) }
  writeJson(join(out, 'screens.json'), doc)
  writeFile(join(out, 'index.html'), picturesPage(doc))
  for (const d of readdirSync(out, { withFileTypes: true })) if (d.isDirectory() && !readdirSync(join(out, d.name)).length) rmSync(join(out, d.name), { recursive: true })

  const { inside, pictures } = counts, refused = [...new Set(fresh.flatMap((s) => s.notOpened.map((x) => x.label)))]
  console.log(`\n${plural(fresh.length, 'screen')} and ${plural(inside, 'sub-screen')}, ${plural(pictures, 'picture')} at ${sizes.join(' and ')}, in ${Math.round((Date.now() - began) / 1000)} s\n${join(out, 'index.html')}`)
  if (refused.length) console.log(`not opened, as pressing them could change something: ${refused.join(', ')}`)
  const more = fresh.filter((s) => s.more)
  if (more.length) console.log(`stopped at ${max} on ${more.map((s) => s.name).join(', ')}; --max takes more`)
  if (unlisted.size) console.log(`linked but not in the list (--follow takes them too): ${[...unlisted.keys()].slice(0, 20).join(', ')}`)
  if (app.guessed) console.log('the screens were guessed from the routes; app.mjs init writes a list to complete')
  if (stopped) console.log(`stopped early: ${stopped} still to take`)
  if (failed.length || stopped) process.exitCode = 1
})
