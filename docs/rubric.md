# Loupe critique rubric

The checks behind the nine axes. Every finding cites one rule id here (`evidence.rubric`) **in addition to** any project rule or reference trait — the project's own design system always outranks this rubric where they disagree.

Each check says what to look for, the threshold where one exists, and how to measure it (`cdp` = `scripts/cdp.mjs`; `components`, `health` and `scroll` are the scripts of those names; the files they write are listed in [`pipeline.md`](pipeline.md)). Judge the whole screen: the first view, every scroll capture (`shots/<screen-id>-scroll-<width>-<area>-NN.png`) and every component state (`states/`). The authoritative source for each family of checks is in [`references.md`](references.md) — read it when a threshold or behaviour is in doubt, and cite it as `evidence.source`.

**The nine axes.** A finding's `axis` is the one its rubric id belongs to — exactly these nine strings, nothing else (`accessibility`, `color`, `type` are rejected by `scripts/validate.mjs`):

| Prefix | `axis` | Family |
| --- | --- | --- |
| L | `layout` | Layout & alignment |
| T | `typography` | Typography & hierarchy |
| C | `colour` | Colour, contrast & polish |
| R | `responsive` | Responsiveness & clipping |
| I | `intent` | Intent & completeness |
| X | `complexity` | Over-complexity |
| D | `dead` | Dead behaviour |
| S | `system` | System & reference fit |
| A | `a11y` | Accessibility (WCAG 2.2 AA) |

**Severity key** (the *Sev* column): **H** = high · **M** = medium · **L** = low — not the L of layout. A default, not a law; context (a primary screen, a destructive action) can raise it.

---

## L · Layout & alignment

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| L1 | Content edges align to a shared grid | left edges of label, input, heading and button columns within 2px; `cdp measure <sel> <sel>…` → `fromPrevious.leftEdgeDelta` | M |
| L2 | Spacing rhythm is consistent | the same relationship (field→field, section→section) uses the same gap everywhere; gaps on the system's scale (`cdp styles --tokens`) | M |
| L3 | Proximity groups what belongs together | inner gap < outer gap: a label is closer to its field than to the previous field; a section's gap > its rows' gap | M |
| L4 | No stray horizontal scroll | `cdp overflow` → `pageScrollsSideways: false` at desktop widths (at the mobile width the same measurement is **R1**, not L4) | H |
| L5 | Nothing overlaps or clips unintentionally | no text under other elements; truncation only with an ellipsis and a way to see the rest | H |
| L6 | Reading measure | body prose 45–90 characters per line; forms ≤ ~640px wide unless two-column on purpose | L |
| L7 | Balance and dead space | no large empty region beside cramped content; the primary content gets the space | M |
| L8 | Concentric radii | nested rounded boxes: inner radius = outer radius − padding (or the system's step) | L |

## T · Typography & hierarchy

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| T1 | A visible hierarchy | one clear page title; each level visibly distinct (size ratio ≥ ~1.2 or weight step) | M |
| T2 | Sizes from the type scale | `cdp styles --tokens` → no off-scale font sizes; no text under 11px except legal/meta | M |
| T3 | The primary action wins | exactly one solid/accent action per group; it's the most prominent control | H |
| T4 | Secondary copy recedes | hints, meta and timestamps are smaller and/or muted, but still pass contrast (A1) | L |
| T5 | Casing is consistent | one convention for labels and buttons (sentence case unless the system says otherwise); no ALL CAPS body text | L |
| T6 | Line height | body 1.4–1.7; headings 1.1–1.3; no clipped descenders | L |
| T7 | Truncation is deliberate | important values (names, amounts, errors) never truncated without a reveal | M |
| T8 | Numbers align | tabular numerals and right alignment in tables and counters | L |

## C · Colour, contrast & polish

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| C1 | Colours from the palette | `cdp styles --tokens` → no off-palette colours; roles used for their meaning | M |
| C2 | Colour carries meaning, consistently | red = danger/error only, green = success/on, amber = warning/needs attention; never colour as the only signal (pair with icon/text) | M |
| C3 | One loud thing | at most one high-saturation or glowing element competing for attention per view | M |
| C4 | Disabled looks disabled — quietly | disabled controls are clearly inert but not heavy grey blocks; never the most prominent thing | L |
| C5 | Depth is consistent | one elevation scale; shadows and borders not both doing the same job | L |
| C6 | Borders earn their place | no box inside a box inside a box; separation by space first, hairlines second, boxes last | M |
| C7 | States are designed | hover, focus, active, selected and error states exist and differ visibly; `states/<screen-id>-<component>.json` → `noVisibleChange` containing `hover` (or `active`) on an interactive component is a C7 finding | M |

## R · Responsiveness & clipping

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| R1 | Works at 390px | every control reachable and usable; no content cut off; `cdp --viewport 390x844 overflow` clean — the page scrolling sideways on mobile is R1 | H |
| R2 | Columns collapse sensibly | multi-column layouts stack in reading order; side panels move below or into a drawer | M |
| R3 | Tabs and toolbars don't clip | overflowing tab strips scroll or wrap; nothing unreachable | H |
| R4 | Media keeps its aspect | images and avatars not squashed; `object-fit` set | L |
| R5 | Touch-friendly on small screens | targets ≥ 24px (A5), ≥ 44px recommended for primary actions on mobile | M |

## I · Intent & completeness

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| I1 | Does what was asked | the user's request and the brief's task and feel are met on every screen in scope | H |
| I2 | Honours decisions | nothing in `.loupe/decisions.json` or the brief's constraints is contradicted | H |
| I3 | Every state is designed | empty, loading, error, disabled, long content, many items — each looks intentional; from `components.json` → `states` (Storybook or safely triggered) and `notSeen` | M |
| I4 | Copy is accurate | labels and help describe what the UI actually does (verify by clicking) | M |
| I5 | Feedback after actions | saving, errors and success are announced near where they happened | M |

## X · Over-complexity

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| X1 | No duplicated control | the same choice offered once per view | M |
| X2 | No repeated text | a hint that restates its label, a description that repeats the title, a count already on the tab | L |
| X3 | Progressive disclosure | rarely-used options behind "Advanced"; search still reaches them | M |
| X4 | Fewest fields for the job | every field earns its place; defaults chosen so most people change nothing | M |
| X5 | No nested chrome | no double headers, no box in a box, no frame around a single item | M |
| X6 | One way to do a thing | not two saves, not a dialog plus an inline editor for the same object | M |

## D · Dead behaviour

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| D1 | Controls do something | click (safely) every button and link in scope; each has a visible effect | H |
| D2 | Links go somewhere | no `href="#"` or empty handlers; no 404s | H |
| D3 | Counts are right | badges and "N of M" match the content | M |
| D4 | No impossible states | two contradictory messages at once; a filter on a list that has no filter | M |
| D5 | Affordances are honest | hover/pointer styling only on things that can be used; inert things don't look clickable | L |
| D6 | No console errors | `health-<screen-id>.json` → `consoleErrors` (or `cdp errors`) clean after load and after each interaction | M |
| D7 | Destructive actions are guarded | delete/clear/reset confirm, or offer undo | H |
| D8 | What's behind the UI is broken | `health-<screen-id>.json` → `failed` (HTTP 4xx/5xx, network errors, blocked by CORS / CSP / mixed content), `sockets` (WebSocket or EventSource failed or dropped) or `exceptions` (uncaught, unhandled rejections) while loading or using the screen; name the request or error and what the user did. One finding per distinct cause, with a count | H |

## S · System & reference fit

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| S1 | Values on the system's scales | `cdp styles --tokens .loupe/system.json` → off-scale spacing, radii, sizes, colours; group repeats with a count | M |
| S2 | Shared components used | no one-off button, field, dialog or table where the kit has one | M |
| S3 | Documented rules followed | each rule in `system.json` → `rules` | M |
| S4 | Reference traits present | each *borrow* trait of the chosen references, measured where possible | M |
| S5 | No reference traits it was told to avoid | each *avoid* trait | L |
| S6 | Repo conventions kept | new or changed code follows `patterns.mjs conventions` (styling, class helper, variants, naming, exports) and reuses the component `patterns.mjs examples` points to | M |

## A · Accessibility (WCAG 2.2 AA)

Measured with `cdp a11y` — run it on every screen in **a11y** mode and on primary screens in every audit.

| Id | Check | WCAG | How | Sev |
| --- | --- | --- | --- | --- |
| A1 | Text contrast ≥ 4.5:1 (≥ 3:1 for 24px+ or 18.66px+ bold) | 1.4.3 | `a11y.contrast` — the failures, measured against the composited background (text on gradients, images or glass measured from the rendered pixels). `a11y.contrastFromPixels` lists such text that passed — not a finding; `a11y.summary.contrastUnmeasured` counts text that couldn't be measured — judge it on the shot | H |
| A2 | UI component and focus-ring contrast ≥ 3:1 | 1.4.11 | inspect borders of inputs, switches, focus rings (`cdp eval`) | M |
| A3 | Every control has an accessible name | 4.1.2 | `a11y.names` — placeholder alone is not a name | H |
| A4 | Images have alt text (empty `alt=""` if decorative) | 1.1.1 | `a11y.alt` | M |
| A5 | Targets ≥ 24×24px (or spaced) | 2.5.8 | `a11y.targets` | M |
| A6 | Keyboard reaches everything, in a sensible order | 2.1.1, 2.4.3 | `a11y.focus.order` — compare with visual order | H |
| A7 | Focus is always visible | 2.4.7 | `a11y.focus.invisible`; `states/<screen-id>-<component>.json` → `noVisibleChange` containing `focus-visible` | H |
| A8 | Focus never lands off-screen or behind overlays | 2.4.11 | `a11y.focus.offscreen` | M |
| A9 | Structure: one h1, no skipped levels, a `main` landmark | 1.3.1 | `a11y.structure` | L |
| A10 | Page language set; ids unique | 3.1.1 (unique ids: best practice — they break `label for` and ARIA references; 4.1.1 Parsing was removed in 2.2) | `a11y.structure` | L |
| A11 | Information not by colour alone | 1.4.1 | by eye (C2) | M |
| A12 | Reflow at 320px without loss | 1.4.10 | `cdp shot <file> 320x720` + `cdp --viewport 320x720 overflow` | M |
| A13 | Motion respects reduced-motion | 2.3.3 | emulate `prefers-reduced-motion` (`cdp eval` on media queries) and look | L |

Automated checks find perhaps a third of real accessibility problems. Say so in an a11y summary, and list what was checked only by eye.
