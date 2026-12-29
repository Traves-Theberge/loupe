---
name: craft-qa
description: Loupe craft — QA. Test like a quality engineer — charters, real content, boundaries, odd timing and odd paths — and write defects others can reproduce. Load in Review, Critique, Verify, and before calling a fix done.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · QA

Demo data is short, tidy and in one language. Ask of every screen: what would real life put here?

## Explore with a charter

Write one line per screen in `notes.md` before you start: *Explore <the screen> with <this data or condition> to find <this kind of problem>.* Take ideas from these six (https://www.satisfice.com/download/heuristic-test-strategy-model):

| Angle | Try |
| --- | --- |
| **Structure** | every part of the screen, including the ones that show rarely |
| **Function** | each thing it does, and what it does on failure |
| **Data** | none, one, many, too many; long, unbroken, other alphabets, emoji, zero, negative, missing, duplicate |
| **Platform** | each size, zoom, dark theme, keyboard only, reduced motion |
| **Operations** | Back and forward, reload halfway, a direct link, two tabs, leaving with unsaved changes |
| **Time** | slow, offline, a double press, an expired session, midnight, other time zones |

Only in states the click guard and the profile's `safety` allow. What would change real data is judged from the code and said so.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Real content** — long, translated, unbroken | `stress <run> <screen-id>`: text at a translation's length, one long word, the reader's spacing, 200% zoom; look at each shot it saves | I25, T9 | https://www.w3.org/International/articles/article-text-size |
| **How many** — none, one, many | an empty list, "1 items", a thousand rows, a name that is missing | I3, I25 | craft |
| **Slow and broken** | loading, timeout and failure each say so; a second press doesn't submit twice | I5, D8 | https://www.nngroup.com/articles/response-times-3-important-limits/ |
| **Odd paths** | reload and direct links open the same thing; Back works; unsaved work isn't lost without a word | I16, D4 | https://www.nngroup.com/articles/user-control-and-freedom/ |
| **Loads and stays still** | largest content within 2.5 s, layout shift at most 0.1: the snippet below. One run on one machine is a hint; field data decides | I26 | https://web.dev/articles/vitals |
| **Behind the screen** | `health`: failed requests, dropped sockets, exceptions | D6, D8 | craft |
| **Nothing else broke** | compare with the last run at every size; open every screen that uses a changed component | S2 | craft |

## Measure loading

In a visible window, right after `cdp reload`:

```
cdp eval "new Promise(r=>{let lcp=0,cls=0;new PerformanceObserver(l=>l.getEntries().forEach(e=>lcp=e.startTime)).observe({type:'largest-contentful-paint',buffered:true});new PerformanceObserver(l=>l.getEntries().forEach(e=>{if(!e.hadRecentInput)cls+=e.value})).observe({type:'layout-shift',buffered:true});setTimeout(()=>r({lcp:Math.round(lcp),cls:+cls.toFixed(3)}),1500)})"
```

`cls` here is the plain sum, so it can read higher than the official score. `lcp: 0` means nothing was recorded (a hidden window): not a pass.

## Write the defect

- **Steps** that start from a known place, **what happens**, **what should happen**, and the size: all in `detail`.
- Do it twice. If it happens only sometimes, say how often.
- One defect per finding, with the smallest set of steps that still shows it.

## On a phone

- Turn it sideways, open the keyboard, and use the longest language you ship.
- Try the slowest thing on the screen on a slow connection.

## Fix

- Let boxes grow: `min-height`, not `height`; `overflow-wrap: anywhere` on names, ids and addresses.
- Plurals and dates come from `Intl`, not from adding an "s".
- For a bug that could come back, add a test in the project's own framework.
