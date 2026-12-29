---
name: add-reference
user-invocable: false
disable-slash-command: true
description: Add a design reference for Loupe to learn from — a URL or an image, captured and measured, with what to borrow and what to avoid. Use when the user names a product or page they like (make it feel like Linear) or shares a screenshot or mockup. Triggers — "make it feel like Linear", "use this screenshot as a reference", "learn from this page".
argument-hint: "[url or image path] [what you like about it, which screens it's for]"
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


Use the `loupe:ground-references` skill to add this reference:

$ARGUMENTS

Study it whole (URLs in Loupe's own browser, public pages only: sections, menus, footer, phone menu, subpages), note what its parts teach until `research.mjs --check` exits 0, and write `.loupe/references/<slug>/ref.json` with what to **borrow** and what to **avoid**. If the user didn't say what they like about it or which screens it's for, ask once, offering what you noticed as options. Show `Loupe · Reference — capturing <name>` first. Then show it in the gallery (`/refs`) and list the borrow and avoid traits.
