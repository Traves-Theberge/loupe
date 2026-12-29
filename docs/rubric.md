# Loupe critique rubric

The checks behind the nine axes. Every finding cites one rule id here (`evidence.rubric`) **in addition to** any project rule or reference trait — the project's own design system always outranks this rubric where they disagree.

Each check says what to look for, the threshold where one exists, and how to measure it (`cdp` = `scripts/cdp.mjs`; `components`, `health`, `scroll`, `fit` and `controls` are the scripts of those names; the files they write are listed in [`pipeline.md`](pipeline.md)). Judge the whole screen: the first view, every scroll capture (`shots/<screen-id>-scroll-<width>-<area>-NN.png`), every component state (`states/`) and every size — `fit-`, `tooltips-` and `controls-<screen-id>-<w>.json` exist for each of the profile's `viewports.sizes`, and a finding from them carries its size in `viewport` (`"390x844"`). The authoritative source for each family of checks is in [`references.md`](references.md) — read it when a threshold or behaviour is in doubt, and cite it as `evidence.source`.

**The nine axes.** A finding's `axis` is the one its rubric id belongs to — exactly these nine strings, nothing else (`accessibility`, `color`, `type` are rejected by `scripts/validate.mjs`):

| Prefix | `axis` | Family |
| --- | --- | --- |
| L | `layout` | Layout & alignment |
| T | `typography` | Typography & hierarchy |
| C | `colour` | Colour, contrast & polish |
| R | `responsive` | Responsiveness & clipping |
| I | `intent` | Intent, usability & interaction |
| X | `complexity` | Over-complexity |
| D | `dead` | Dead behaviour |
| S | `system` | System & reference fit |
| A | `a11y` | Accessibility (WCAG 2.2 AA) |

**Severity key** (the *Sev* column): **H** = high · **M** = medium · **L** = low — not the L of layout. A default, not a law; context (a primary screen, a destructive action) can raise it. Argue the final severity from how many people meet it, how hard it is to get past, and whether it keeps happening ([`expert.md`](expert.md)).

---

## L · Layout & alignment

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| L1 | Content edges align to a shared grid | left edges of label, input, heading and button columns within 2px; `cdp measure <sel> <sel>…` → `fromPrevious.leftEdgeDelta` | M |
| L2 | Spacing rhythm is consistent | the same relationship (field→field, section→section) uses the same gap everywhere; gaps on the system's scale (`cdp styles --tokens`) | M |
| L3 | Proximity groups what belongs together | inner gap < outer gap: a label is closer to its field than to the previous field; a section's gap > its rows' gap | M |
| L4 | No stray horizontal scroll | `cdp overflow` → `pageScrollsSideways: false` at desktop widths (at the mobile width the same measurement is **R1**, not L4) | H |
| L5 | Nothing overlaps or clips unintentionally | no text under other elements; truncation only with an ellipsis and a way to see the rest | H |
| L6 | Reading measure | long reading text (articles, help, terms) 45–90 characters per line; app text uses its container instead; forms ≤ ~640px wide unless two-column on purpose | L |
| L7 | Balance and dead space | no large empty region beside cramped content; the primary content gets the space | M |
| L8 | Concentric radii | nested rounded boxes: inner radius = outer radius − padding (or the system's step) | L |

**Uses the size well** — not just "doesn't break" (R) but laid out for the size it is seen at. Judge each profile size on its own shot and its `fit-<screen-id>-<w>.json`; a finding cites the size (`viewport: "768x1024"`) and says what the layout should become there.

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| L9 | Tablet adapts, not squashed | at 768: a desktop two-column layout (sidebar + content, label column + field column) that only shrank — content column under ~480px, labels wrapping to three lines — should stack, move the side panel into a drawer, or drop to one column | M |
| L10 | Data reshapes on phones | at 390: a table wider than the screen (`fit` → `past-edge` with a table cause, or a sideways-scrolling table holding the main content) should become stacked rows or cards with the two or three key values; a wide table scrolling inside its own box is acceptable only for genuinely tabular data | M |
| L11 | Toolbars collapse | when a toolbar or action row wraps to a second line or runs past the edge (`fit` → `past-edge` with a flex-row cause), its secondary actions go into a "More" menu; the primary stays visible | M |
| L12 | Mobile forms: one column, reachable actions | at 390: forms single-column with full-width inputs (no side-by-side fields under ~160px each); on a form taller than the window, the submit and cancel actions stay reachable — a sticky footer or repeated at the top — not only at the very end | M |
| L13 | Wide screens use the space | at 1440 and up: long reading text under ~75ch (measure with `cdp measure` — width ÷ font size × ~2); a single narrow column with more than half the window empty, or full-width prose, should take a max-width, a second column or a side panel | L |
| L14 | What matters comes first and biggest | squint at the shot: the group and the thing people came for are still obvious; on a phone they are in the first screen | M |
| L15 | Seen order is DOM order | the shot read top to bottom matches `a11y.focus.order`; `order` and grid placement do not rearrange meaning | M |
| L16 | Controls sit by what they change | a filter by its list, a setting's action in its row; sibling controls the same size | M |

## T · Typography & hierarchy

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| T1 | A visible hierarchy | one clear page title; each level visibly distinct (size ratio ≥ ~1.2 or weight step) | M |
| T2 | Sizes from the type scale | `cdp styles --tokens` → no off-scale font sizes; no text under 11px except legal/meta | M |
| T3 | The primary action wins | one filled main button per view, a dialog being its own view (`tells` → `primaries`); it's the most prominent control | H |
| T4 | Secondary copy recedes | hints, meta and timestamps are smaller and/or muted, but still pass contrast (A1) | L |
| T5 | Casing is consistent | one convention for labels and buttons (sentence case unless the system says otherwise); no capitals, short labels included (`tells` → `caps`) | L |
| T6 | Line height | body 1.4–1.7; headings 1.1–1.3; no clipped descenders | L |
| T7 | Truncation is deliberate | important values (names, amounts, errors) never truncated without a reveal | M |
| T8 | Numbers align | tabular numerals and right alignment in tables and counters | L |
| T9 | Text survives zoom and spacing | nothing cut or overlapping at 200% text, or with line height 1.5×, paragraph spacing 2×, letter spacing 0.12× and word spacing 0.16× the font size (`stress-<screen-id>.json` → cases `spacing` and `zoom`) | M |
| T10 | Headings wrap well | no single word left on the last line at any checked size | L |
| T11 | Few families | at most two type families, each with one job (monospace for code not counted) | L |
| T12 | Monospace is for machine text | code, commands and ids only; menus, options and prose use the body font (`tells` → `mono`) | L |

## C · Colour, contrast & polish

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| C1 | Colours from the palette | `cdp styles --tokens` → no off-palette colours; roles used for their meaning | M |
| C2 | Colour carries meaning, consistently | red = danger/error only, green = success/on, amber = warning/needs attention; never colour as the only signal (pair with icon/text) | M |
| C3 | One loud thing | at most one high-saturation element competing for attention per view; a glow is X8 | M |
| C4 | Disabled looks disabled — quietly | disabled controls are clearly inert but not heavy grey blocks; never the most prominent thing; `controls` → `disabledLooksDisabled` false (it looks exactly like its enabled twin) is a C4 finding | L |
| C5 | Depth is consistent | one elevation scale; shadows and borders not both doing the same job | L |
| C6 | Borders earn their place | no box inside a box inside a box; separation by space first, hairlines second, boxes last | M |
| C7 | States are designed | hover, focus, active, selected and error states exist and differ visibly; `states/<screen-id>-<component>.json` → `noVisibleChange` containing `hover` (or `active`) on an interactive component, or `controls` → `hover` / `active` false, is a C7 finding — not when its severity is `info` (a selected or checked option, where hover changing nothing is expected) | M |
| C8 | Colour in proportion | mostly neutral, some support, a little accent (about 60 / 30 / 10); greys share one temperature | M |
| C9 | Every theme is designed | when the app has light and dark, both are captured and pass C1–C8 and A1 | M |

## R · Responsiveness & clipping

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| R1 | Works at 390px | every control reachable and usable; no content cut off — judged on the 390 shot by eye; what `fit` measures at 390 (past an edge, page widened, dialogs) is R6–R8, not R1 | H |
| R2 | Columns collapse sensibly | multi-column layouts stack in reading order; side panels move below or into a drawer | M |
| R3 | Tabs and toolbars don't clip | overflowing tab strips scroll or wrap; nothing unreachable | H |
| R4 | Media keeps its aspect | images and avatars not squashed; `object-fit` set | L |
| R5 | Touch-friendly on small screens | targets ≥ 24px (A5), ≥ 44px recommended for primary actions on mobile | M |
| R6 | Fits at every size | at each profile size (`viewports.sizes`), `fit-<screen-id>-<w>.json` → no `past-edge` (an element past the left or right edge, outside any area that scrolls on purpose — the cause is named: an `auto` grid track, a row that won't wrap, nowrap text, a table, a fixed width) and no `clipped` (content cut off sideways, no ellipsis). One finding per element per size | H |
| R7 | The page is never wider than the window | `fit` → `page-widened`: `innerWidth` or the document's scroll width past the emulated width (a tab strip that makes a 390px page 855px wide). Name the culprit `fit` gives | H |
| R8 | Dialogs and sheets fit, footer reachable | `fit` → `dialog-too-big` (taller or wider than the window) and `dialog-footer-unreachable` (a footer button that stays off screen even scrolled into view — the Save out of reach); check the short size (1280x640) too | H |
| R9 | Tooltips and popovers fit | `tooltips-<screen-id>-<w>.json` → `tooltip-off-screen`, `tooltip-clipped` (text cut inside its own box — often a max-height from the space available), `tooltip-long` (over ~300 characters: move it into the page) | M |
| R10 | Fixed and sticky bars cover nothing | `fit` → `covered`: a control or text under a fixed or sticky bar at the end of the scroll, where it can't be scrolled clear — pad the scroll area by the bar's height | M |

## I · Intent, usability & interaction

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| I1 | Does what was asked | the user's request and the brief's task and feel are met on every screen in scope | H |
| I2 | Honours decisions | nothing in `.loupe/decisions.json` or the brief's constraints is contradicted | H |
| I3 | Every state is designed | empty, loading, error, disabled, long content, many items — each looks intentional; from `components.json` → `states` (Storybook or safely triggered) and `notSeen` | M |
| I4 | Copy is accurate | labels and help describe what the UI actually does (verify by clicking) | M |
| I5 | Feedback after actions | saving, errors and success are announced near where they happened | M |
| I6 | Menus, selects and popovers open and fit | `controls-<screen-id>-<w>.json` → `opens` (through the guarded path: real pointer, then the pointerdown sequence), `fits` (inside the window), `notClipped` (not cut off by an `overflow: hidden` ancestor — portal it), `readable` (every option visible and labelled) | H |
| I7 | Keyboard works in menus | `controls` → `arrowKeys` (ArrowDown moves the highlight), `escapeCloses`, `focusReturns` (Escape puts focus back on the trigger), `closed` | M |
| I8 | Safe controls do what they say | `controls` → `switchesPanel` (a tab shows its panel), `opensRegion` (a disclosure opens its region), `narrows` (typing in a filter narrows a list near it — any list in the closest main or section, or a "no results" message; severity `unknown` means the list it filters wasn't found, check by hand, not a finding). Guarded controls (`notExercised: "guarded — …"`) are judged from their states only, never pressed | H |
| I9 | Inputs fit their size | `controls` → `label` (not a placeholder alone — that is A3), `placeholderFits`, `widthFits` (inside the window and its container); `mobileFontSize` under 16px at a phone width is info (iOS zooms the page on focus) — a finding only when the brief targets phones | M |
| I10 | Icon-only controls explain themselves | `controls` → `tooltip` on an icon-only control: a real tooltip on hover and focus, not a native `title` (`tooltips` → `native-title`); its accessible name is A3 | M |
| I11 | Component follows its standard | roles, keys and rules for its kind in `standards.json` (`components standards <run>`), and the project library's own page | M |
| I12 | Motion explains, briefly | transitions 100–500 ms with a purpose, from one or two tokens; nothing moves when content loads or a thing is hovered or selected (no font-weight change); one skeleton shaped like the result, never "empty" flashing first; INP ≤ 200 ms | L |
| I13 | Forms prevent and explain errors | rules stated before the field; an error next to it, in words, with the fix; typed content kept; `autocomplete` on personal fields | M |
| I14 | Words are plain and specific | buttons name their action, links make sense alone, one name per thing, sentence case | L |

**Usability** — judged on tasks and across screens, not on one shot (`craft-usability`, `craft-navigation`, `craft-data`, `craft-qa`).

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| I15 | Tasks can be finished | every step in `walkthrough.json` answers yes to all four questions: they know to do it, see the control, understand it, and see that it worked | H |
| I16 | There is a way out | cancel, back and undo where people change their minds; Back returns to the same place with filters and typing kept; unsaved work is never lost without a word | M |
| I17 | Recognise, don't recall | nothing to remember between screens; options, formats and recent items shown; the user's words, not ids or internal terms; help where it is needed | M |
| I18 | Fast for regulars | the most repeated task has a short path: shortcut, bulk action, remembered choice — when the product is used daily | L |
| I19 | People know where they are | the current place is marked, not by colour alone; labels predict what they open; a way back up; main destinations visible when there is room | M |
| I20 | Things can be found | search is a visible box that keeps the query; active filters show, with a count and one press to clear; no results offers a next step | M |
| I21 | Honest design | no deceptive pattern: preselected extras, hidden costs, false urgency or scarcity, guilt in the decline button, cancelling harder than signing up. Always `needsDecision` | H |
| I22 | The same on every screen | shots side by side: one thing has one name, place, look and behaviour throughout | M |
| I23 | Charts answer a question | the right form (length and position, not angle, area or 3D), bars from zero, a title, units and period, a comparison | M |
| I24 | Tables do their job | find, compare, view or edit one, act on several; the first column is a name; the header stays in view; actions visible without hover | M |
| I25 | Holds with real content | `stress-<screen-id>.json` → cases `longer`, `word` (and `rtl` when shipped): anything new past an edge, cut off or spilling; also none, one, many | M |
| I26 | Loads and stays still | largest content ≤ 2.5 s and layout shift ≤ 0.1 (`craft-qa` → *Measure loading*); one lab run is a hint — `judgement` unless repeated or field data agrees | M |
| I27 | The whole row works | a row that opens something is clickable all over, through one real link or button, with a sign of it before hover | M |

## X · Over-complexity

| Id | Check | Threshold / how | Sev |
| --- | --- | --- | --- |
| X1 | No duplicated control | the same choice offered once per view | M |
| X2 | No repeated text | a hint that restates its label, a description that repeats the title, a count already on the tab | L |
| X3 | Progressive disclosure | rarely-used options behind "Advanced"; search still reaches them; summary first, long lists cut with "Show more" | M |
| X4 | Fewest fields for the job | every field earns its place; defaults chosen so most people change nothing | M |
| X5 | No nested chrome | no double headers, no box in a box, no frame around a single item (`tells` → `nested-border`) | M |
| X6 | One way to do a thing | not two saves, not a dialog plus an inline editor for the same object | M |
| X7 | Every word earns its place | text people can act without is gone; one label per field, a second line only for an error or a format they'd get wrong (`tells` → `hint`); secondary help in a tooltip | M |
| X8 | No decoration | small labels over headings, "01", words joined by · or \|, coloured left stripes, gradients, glows, pulsing dots, sparkles (`tells`), icons that say nothing — unless the brand does it on purpose | L |
| X9 | Badges mark exceptions | never the normal case or a plain fact | L |
| X10 | Numbers people act on | no count, timestamp, KPI tile or share bar that changes nobody's next step | M |
| X11 | Only what applies | empty sections are hidden; an empty state only where the user can add what is missing, with the button | L |
| X12 | No dialog on a dialog | a step, a panel or an inline change instead (`tells` → `nested-modal`) | M |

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

Measured with `cdp a11y`, and `checkers` where installed — run it on every screen in **a11y** mode and on primary screens in every audit.

| Id | Check | WCAG | How | Sev |
| --- | --- | --- | --- | --- |
| A1 | Text contrast ≥ 4.5:1 (≥ 3:1 for 24px+ or 18.66px+ bold) | 1.4.3 | `a11y.contrast` — the failures, measured against the composited background (text on gradients, images or glass measured from the rendered pixels). `a11y.contrastFromPixels` lists such text that passed — not a finding; `a11y.summary.contrastUnmeasured` counts text that couldn't be measured — judge it on the shot | H |
| A2 | UI component and focus-ring contrast ≥ 3:1 | 1.4.11 | inspect borders of inputs, switches, focus rings (`cdp eval`) | M |
| A3 | Every control has an accessible name | 4.1.2 | `a11y.names`, `controls` → `name` / `label` — placeholder alone is not a name | H |
| A4 | Images have alt text (empty `alt=""` if decorative) | 1.1.1 | `a11y.alt` | M |
| A5 | Targets ≥ 24×24px (or spaced) | 2.5.8 | `a11y.targets`; `controls` → `target` at each size (a control can be fine at 1440 and crowded at 390) | M |
| A6 | Keyboard reaches everything, in a sensible order | 2.1.1, 2.4.3 | `a11y.focus.order` — compare with visual order | H |
| A7 | Focus is always visible | 2.4.7 | `a11y.focus.invisible`; `states/<screen-id>-<component>.json` → `noVisibleChange` containing `focus-visible`; `controls` → `focusVisible` false (no change on the control or the two boxes around it) | H |
| A8 | Focus never lands off-screen or behind overlays | 2.4.11 | `a11y.focus.offscreen` | M |
| A9 | Structure: one h1, no skipped levels, a `main` landmark | 1.3.1 | `a11y.structure` | L |
| A10 | Page language set; ids unique | 3.1.1 (unique ids: best practice — they break `label for` and ARIA references; 4.1.1 Parsing was removed in 2.2) | `a11y.structure` | L |
| A11 | Information not by colour alone | 1.4.1 | by eye (C2) | M |
| A12 | Reflow at 320px without loss | 1.4.10 | `cdp shot <file> 320x720` + `cdp --viewport 320x720 overflow` | M |
| A13 | Motion respects reduced-motion | 2.3.3 (AAA — good practice; what moves by itself is A20) | emulate `prefers-reduced-motion` (`cdp eval` on media queries) and look | L |
| A14 | Status changes are announced | 4.1.3 | saving, results and errors use `role=status` / `role=alert` or a live region (`cdp eval`), without moving focus | M |
| A15 | No drag-only actions | 2.5.7 | anything done by dragging can be done with single presses | M |
| A16 | Focus is never trapped | 2.1.2 | Tab leaves every widget; in a dialog, Escape or Close does | H |
| A17 | The spoken name contains the visible label | 2.5.3 | compare the text on the control with its accessible name | M |
| A18 | Signing in and repeating yourself | 3.3.8, 3.3.7 | paste and password managers work, no puzzle as the only way; nothing already given in this process is asked again (or it is filled in) | M |
| A19 | Every page has its own title, and a way past the menu | 2.4.2, 2.4.1 | `document.title` changes with the route; a skip link or landmarks | M |
| A20 | Time and movement are under control | 2.2.1, 2.2.2 | a time limit can be extended; anything that moves or updates by itself for over 5 seconds can be paused | M |
| A21 | No surprises | 3.2.1, 3.2.2 | focusing or changing a field doesn't move the page, submit or open a window without warning | M |
| A22 | Works both ways up, and zooms | 1.3.4, 1.4.4 | no locked orientation; no `user-scalable=no` or `maximum-scale=1` in the viewport meta (`a11y.structure`) | M |
| A23 | Video and audio can be followed without sound or sight | 1.2.1, 1.2.2, 1.2.3, 1.2.4, 1.2.5 | `a11y.media` → video with sound and no captions; look for a text version of audio, and a description of what only the picture shows | H |
| A24 | Sound never starts by itself | 1.4.2 | `a11y.media` → `autoplay` with sound; over 3 seconds it needs a stop or volume control of its own | M |
| A25 | Reading order in the code makes sense | 1.3.2 | the text in DOM order still reads right (with L15) | M |
| A26 | Instructions don't rely on shape, place or sound | 1.3.3 | "the round button", "on the right", "after the beep" also name the thing | L |
| A27 | Words are text, not a picture of text | 1.4.5 | look at banners, buttons and headings that are images; logos are exempt | M |
| A28 | One-letter shortcuts can be turned off | 2.1.4 | press letters with nothing focused; a shortcut without Ctrl, Alt or Cmd can be switched off, changed, or works only on the focused thing | M |
| A29 | Nothing flashes more than three times a second | 2.3.1 | by eye on video, animation and loaders | H |
| A30 | A simple press does what a gesture or tilting does | 2.5.1, 2.5.4 | swipe, pinch and shake have a button too; tilting can be turned off | M |
| A31 | A press can be taken back | 2.5.2 | press, slide off, let go: nothing happens; actions run on release, not on `pointerdown` | L |
| A32 | Words in another language are marked | 3.1.2 | a passage in another language has its own `lang`; names and common words are exempt | L |
| A33 | Errors are said in words, with the way out | 3.3.1, 3.3.3, 3.3.4 | the field and the mistake are named, and how to fix it; paying, signing and deleting can be checked, confirmed or undone (with I13, D7) | H |
| A34 | Fields say what they want | 3.3.2, 1.3.5 | a visible label or instruction; `a11y.fields` → a personal field without `autocomplete` | M |
| A35 | Headings, labels and links make sense alone | 2.4.6, 2.4.4 | read them without the text around: no "Click here", no two "Details" that go to different places | M |
| A36 | The reader's own text spacing fits | 1.4.12 | `stress` → `spacing` (with T9) | M |
| A37 | What shows on hover can be read and closed | 1.4.13 | the pointer can move onto it, Escape closes it, and it stays until then | M |
| A38 | The same place and name on every page | 3.2.3, 3.2.4, 3.2.6, 2.4.5 | menus, names and help stay in the same order from page to page, and a page can be found in more than one way (with I22) | M |

Every WCAG 2.2 A and AA requirement has a check here; `bench/standards.mjs` makes sure.

**Two more pairs of eyes.** `checkers <run> <screen-id>` runs Lighthouse (with axe) and IBM Equal Access, once the user has agreed to install them. Their failures are measured, so take them over, merged with Loupe's own by element and requirement. What they only ask someone to look at (`look`) is a list for you, never findings.

Automated checks find perhaps a third of real accessibility problems. Say so in an a11y summary, and list what was checked only by eye.
