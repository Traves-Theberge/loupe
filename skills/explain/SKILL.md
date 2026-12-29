---
name: explain
user-invocable: false
disable-slash-command: true
description: Explain a UI component with Loupe — what it is, the file it lives in, its props with types and docs, its variants, real call sites as examples, and every state Loupe has seen it in. Use when the user asks which component something is, where a button or field comes from, how to use or invoke a component, or what is behind a finding ("what is F3?", "explain the Save button", "how do I use FormSection?", "which component is this?").
argument-hint: "[component name | finding id like F3 | element — a selector, text=…, or a description]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Loupe — explain

Asked about: $ARGUMENTS

Contract: `<loupe-root>/docs/pipeline.md` → *Explain*. `components` = `node "<loupe-root>/scripts/components.mjs"`. Read-only — nothing is changed, clicked or saved.

Show the progress line `Loupe · Explain — reading <what was asked>` (`summary-format.md` §0, no `n/m`).

## 1. Resolve what was asked to a component name

Use the newest run in `.loupe/runs/` (the one named, if any).

- **Finding id** (`F3`) — `findings.json` → that finding's `component.name`. No `component`: find its `selector` in the run's `components-<screen-id>.json` instances.
- **Element** (a selector, `text=Save`, or a description like "the save button") — look it up in the run's `components-<screen-id>.json` (instance `selector`, props, text). Not there, or no run: with the app reachable, `components map .loupe/explain-map.json --repo .` on the current page and match there. A description: match on visible text and role; if several match, list them on one line and ask which.
- **Component name** — use it as given.

If nothing resolves, say what was searched and ask for a name or a selector.

## 2. Gather

- `components usage <Name> .` — the file, the doc comment, props (name, type, optional, default, doc), variants (cva), and up to six real call sites.
- The run's `components.json` → `<Name>`: the screens it's on, the states captured (`states/<screen-id>-<component>-<state>.png`, whether each `changes`), and `notSeen`.
- `findings.json` → findings whose `component.name` is this one.

A minified production name (`components map` reports `probably`) is stated with its confidence; exact names and `file:line` need the dev server.

## 3. Answer

The explain card (`summary-format.md` §7) — nothing before it, nothing after. Give state shots as absolute paths only when the user asked to see them. At most one tip (`explain.point`), if not shown this session.
