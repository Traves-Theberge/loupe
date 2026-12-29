---
name: craft-navigation
description: Loupe craft — Navigation and finding things. Judge and improve menus, wayfinding, labels, breadcrumbs, search, filters and sorting. Load when a run covers more than one screen, or a screen has a menu, search, filters or a long list.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Navigation

Drop someone on any screen. Can they tell where they are, what else there is, and how to get back?

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **You are here** | the current item is marked in the menu, by more than colour; heading, page title and menu label agree | I19, A19 | https://www.nngroup.com/articles/navigation-you-are-here/ |
| **Visible** — not hidden when there is room | at desktop widths the main destinations show without opening a menu | I19 | https://www.nngroup.com/articles/menu-design/ |
| **Labels predict** — the scent of what is behind them | cover the page and guess what each label opens, then open it; a wrong guess is a finding | I19, I14 | https://www.nngroup.com/articles/information-scent/ |
| **Same place** — on every screen | the menu keeps its order and position from screen to screen | I22 | https://www.w3.org/WAI/WCAG22/Understanding/consistent-navigation.html |
| **Way back** — in deep structures | breadcrumbs or a parent link from the third level down | I19 | https://www.nngroup.com/articles/breadcrumbs/ |
| **Opens on press** | submenus open on click, not only on hover, and show that they open | I6, I19 | https://www.nngroup.com/articles/menu-design/ |
| **Search is a box** | visible where people look, wide enough for a typical query, with the query kept beside the results | I20 | https://www.nngroup.com/articles/search-visible-and-simple/ |
| **Filters speak the user's language** | predictable, free of jargon, most useful first; what is on shows, with a count and one press to clear | I20 | https://www.nngroup.com/articles/filter-categories-values/ |
| **No dead end** | no results: repeat the query, say why, offer the next step | I20, I3 | https://www.nngroup.com/articles/empty-state-interface-design/ |
| **More than one way** | search, menu or a list all lead there (not needed for a step in a process) | I19 | https://www.w3.org/WAI/WCAG22/Understanding/multiple-ways.html |

## On a phone

- The few main destinations stay visible (a tab bar) and the rest go in a menu.
- An opened menu shows where you are, and closes with Back.
- Filters go in a sheet that says how many results it will show.

## Fix

- Rename before you rearrange: most navigation problems are label problems.
- Mark the current item with `aria-current="page"` and style that attribute.
- Tabs, filters and pages live in the URL, so a view can be shared and survives a reload.
- Set a unique `<title>` on every route, also in a single-page app.
- Group by what people do, not by how the team or the database is organised.
