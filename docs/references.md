# Reference documentation — where Loupe's rules come from

Loupe's skills and rubric cite these sources so a process is done the documented way rather than from memory. **Order of authority:** the project's own design system and docs → the platform or framework's official guidance → the standards below → general craft. Links were checked on 2026-12-14; the craft, method and WCAG rows added since, on 2026-12-25.

**How to use this file.** When a stage hits a judgement it can't settle from the project itself — a contrast edge case, how a dialog should trap focus, whether a pattern is a known usability problem — open the source listed for that check (WebFetch, or read it if already cached) and cite it in the finding's `evidence.source`. Never quote a standard from memory when the exact threshold matters; read it.

## Status of the standards (checked 2026-12-25)

- **WCAG 2.2** is the current W3C Recommendation, and since October 2025 an ISO standard, [ISO/IEC 40500:2025](https://www.w3.org/WAI/news/2025-10-21/wcag22-iso/). Loupe judges against its A and AA criteria.
- **WCAG 3.0** is still a working draft. Don't cite it, or APCA contrast, as a requirement.
- **EU:** [EN 301 549](https://digital-strategy.ec.europa.eu/en/policies/web-accessibility-directive-standards-and-harmonisation) is the standard behind the accessibility laws. Version 4.1.1 (September 2026) moves it from WCAG 2.1 to 2.2; it counts legally only once the Official Journal cites it — check before saying so.
- Loupe reports conformance problems. It doesn't certify, and doesn't give legal advice.

## Method — how an expert reviews

| Topic | Source | Used by |
| --- | --- | --- |
| What an interaction designer must be able to do | https://ddat-capability-framework.service.gov.uk/role/interaction-designer | `expert.md` |
| Running a heuristic evaluation | https://www.nngroup.com/articles/how-to-conduct-a-heuristic-evaluation/ | `expert.md`, Critique |
| What an expert review contains | https://www.nngroup.com/articles/ux-expert-reviews/ | finding fields, `works` |
| Cognitive walkthrough — four questions per step | https://www.nngroup.com/articles/cognitive-walkthroughs/ | I15, `walkthrough.json` |
| Severity: frequency, impact, persistence | https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/ | severity |
| Critique against objectives, not taste | https://www.nngroup.com/articles/design-critiques/ | `expert.md` |
| How language models do at this | https://arxiv.org/html/2506.16345v1 · https://arxiv.org/html/2507.02306v1 · https://arxiv.org/html/2512.04262v1 | the challenge pass, I22 |
| Test ideas: structure, function, data, platform, operations, time | https://www.satisfice.com/download/heuristic-test-strategy-model | `craft-qa` |
| Test charters and sessions | https://www.satisfice.com/download/session-based-test-management | `craft-qa` |

## Accessibility — the normative sources

| Topic | Source | Used by |
| --- | --- | --- |
| The standard (WCAG 2.2) | https://www.w3.org/TR/WCAG22/ | rubric A, `a11y` mode |
| Text contrast 4.5:1 / 3:1 (1.4.3) | https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html | A1, `cdp a11y` |
| UI component & focus contrast 3:1 (1.4.11) | https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html | A2 |
| Not by colour alone (1.4.1) | https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html | A11, C2 |
| Name, role, value (4.1.2) | https://www.w3.org/WAI/WCAG22/Understanding/name-role-value.html | A3 |
| How accessible names are computed | https://www.w3.org/TR/accname-1.2/ | A3, `cdp a11y` names |
| Target size 24×24 (2.5.8) | https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html | A5, R5 |
| Focus order (2.4.3) | https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html | A6 |
| Focus visible (2.4.7) | https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html | A7 |
| Focus not obscured (2.4.11) | https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html | A8, R10 |
| Info and relationships — headings, landmarks, labels (1.3.1) | https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html | A9 |
| Reflow at 320px (1.4.10) | https://www.w3.org/WAI/WCAG22/Understanding/reflow.html | A12, R1, R6, R7 |
| Content on hover or focus (1.4.13) | https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html | R9, I10, `fit --tooltips` |
| Consistent help (3.2.6) | https://www.w3.org/WAI/WCAG22/Understanding/consistent-help.html | I-checks |
| Component behaviour — dialogs, tabs, switches, menus, comboboxes | https://www.w3.org/WAI/ARIA/apg/patterns/ (e.g. [dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/), [switch](https://www.w3.org/WAI/ARIA/apg/patterns/switch/)) | D-checks on keyboard behaviour, A6, I8, Fix |
| Menu button — opens on press, arrows move, Escape closes and returns focus | https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/ | I6, I7, `controls` |
| Combobox and listbox — the highlight follows the arrows (focus or `aria-activedescendant`) | https://www.w3.org/WAI/ARIA/apg/patterns/combobox/ · https://www.w3.org/WAI/ARIA/apg/patterns/listbox/ | I6, I7, `controls` |
| Disclosure — `aria-expanded` and the region it controls | https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/ | I8, `controls` |
| Text spacing (1.4.12) and resize to 200% (1.4.4) | https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html · https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html | T9 |
| Status messages (4.1.3) | https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html | A14 |
| Dragging has an alternative (2.5.7) | https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html | A15 |
| Motion from interactions (2.3.3) | https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html | A13, I12 |
| Error identification (3.3.1), labels (3.3.2), input purpose (1.3.5) | https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html · https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html · https://www.w3.org/WAI/WCAG22/Understanding/identify-input-purpose.html | I13 |
| No keyboard trap (2.1.2) | https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html | A16 |
| Label in name (2.5.3) | https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html | A17 |
| Sign-in without a puzzle (3.3.8), nothing asked twice (3.3.7) | https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html · https://www.w3.org/WAI/WCAG22/Understanding/redundant-entry.html | A18 |
| Page titles (2.4.2), a way past the menu (2.4.1) | https://www.w3.org/WAI/WCAG22/Understanding/page-titled.html · https://www.w3.org/WAI/WCAG22/Understanding/bypass-blocks.html | A19 |
| Time limits (2.2.1), moving content (2.2.2) | https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html · https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html | A20 |
| No surprise on focus (3.2.1) or input (3.2.2) | https://www.w3.org/WAI/WCAG22/Understanding/on-focus.html · https://www.w3.org/WAI/WCAG22/Understanding/on-input.html | A21 |
| Orientation (1.3.4) | https://www.w3.org/WAI/WCAG22/Understanding/orientation.html | A22 |
| Consistent navigation (3.2.3) and names (3.2.4), more than one way (2.4.5) | https://www.w3.org/WAI/WCAG22/Understanding/consistent-navigation.html · https://www.w3.org/WAI/WCAG22/Understanding/consistent-identification.html · https://www.w3.org/WAI/WCAG22/Understanding/multiple-ways.html | I19, I22 |
| Link purpose (2.4.4), headings and labels (2.4.6) | https://www.w3.org/WAI/WCAG22/Understanding/link-purpose-in-context.html · https://www.w3.org/WAI/WCAG22/Understanding/headings-and-labels.html | I14 |
| Checking what is serious before it is sent (3.3.4) | https://www.w3.org/WAI/WCAG22/Understanding/error-prevention-legal-financial-data.html | D7 |
| Text alternatives for charts; table markup | https://www.w3.org/WAI/tutorials/images/complex/ · https://www.w3.org/WAI/tutorials/tables/ | A4, A9, I23 |
| A role is a promise | https://www.w3.org/WAI/ARIA/apg/practices/read-me-first/ | I11, `craft-build` |
| Larger targets 44×44 (2.5.5, AAA) | https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html | R5 |
| Rule explanations and fixes (axe) | https://dequeuniversity.com/rules/axe/ | Fix — how to repair an A-finding |
| Practical guides | https://developer.mozilla.org/en-US/docs/Web/Accessibility · https://web.dev/learn/accessibility | Fix |
| Accessible component recipes | https://inclusive-components.design/ | Fix, redesign directions |

## Usability and interaction

| Topic | Source | Used by |
| --- | --- | --- |
| Ten usability heuristics (visibility of status, error prevention, consistency, minimalism…) | https://www.nngroup.com/articles/ten-usability-heuristics/ | I, D, X checks |
| Progressive disclosure | https://www.nngroup.com/articles/progressive-disclosure/ | X3 |
| Laws of UX (Hick, Fitts, Jakob, proximity, Miller…) | https://lawsofux.com/ | L3 proximity, X4, R5 |
| Forms: one thing per page, error messages | https://design-system.service.gov.uk/patterns/question-pages/ · https://design-system.service.gov.uk/components/error-message/ | I5, forms critique, Fix |
| A way out, undo | https://www.nngroup.com/articles/user-control-and-freedom/ | I16 |
| Consistency and standards | https://www.nngroup.com/articles/consistency-and-standards/ | I22 |
| Recognition over recall | https://www.nngroup.com/articles/recognition-and-recall/ | I17 |
| Shortcuts for regulars | https://www.nngroup.com/articles/flexibility-efficiency-heuristic/ | I18 |
| The heuristics in complex applications | https://www.nngroup.com/articles/usability-heuristics-complex-applications/ | I15–I22 in dense tools |
| Confirmations · error messages | https://www.nngroup.com/articles/confirmation-dialog/ · https://www.nngroup.com/articles/error-message-guidelines/ | D7, I13 |
| Menus, wayfinding, breadcrumbs | https://www.nngroup.com/articles/menu-design/ · https://www.nngroup.com/articles/navigation-you-are-here/ · https://www.nngroup.com/articles/breadcrumbs/ | I19 |
| Labels that predict | https://www.nngroup.com/articles/information-scent/ | I19 |
| Search · filters | https://www.nngroup.com/articles/search-visible-and-simple/ · https://www.nngroup.com/articles/filter-categories-values/ | I20 |
| Tables, also on phones | https://www.nngroup.com/articles/data-tables/ · https://www.nngroup.com/articles/mobile-tables/ | I24, L10 |
| Charts and dashboards | https://www.nngroup.com/articles/choosing-chart-types/ · https://www.nngroup.com/articles/dashboards-preattentive/ | I23 |
| Deceptive patterns, with the laws and cases for each | https://www.deceptive.design/types | I21 |
| Proven patterns for whole tasks | https://design-system.service.gov.uk/patterns/ | redesign directions |
| E-commerce and form usability research | https://baymard.com/blog | checkout / forms critique |

## Craft — components, type, layout, colour, motion, words

The `craft-*` skills carry the thresholds; these are the pages behind them.

| Topic | Source | Used by |
| --- | --- | --- |
| Each kind of component: pattern, keys, rules | `scripts/lib/component-kinds.mjs`, printed by `components standards <kind…>` | I11, C7, `craft-components` |
| Button states | https://www.nngroup.com/articles/button-states-communicate-interaction/ | C7 |
| Buttons: ranking and labels | https://www.carbondesignsystem.com/building-blocks/core/components/button/guidelines · https://design-system.service.gov.uk/components/button/ | T3, I14 |
| The same component in many design systems | https://component.gallery/components/ | `craft-components`, redesign directions |
| Visual hierarchy | https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ | T1, L14 |
| Colour proportion and count | https://www.nngroup.com/articles/color-enhance-design/ | C8 |
| Light and dark | https://web.dev/articles/color-scheme | C9 |
| Responsive type and layout | https://web.dev/learn/design/typography · https://web.dev/learn/design/macro-layouts · https://web.dev/learn/design/micro-layouts · https://utopia.fyi/ | T1, L9–L13 |
| Line length, line spacing, key rules | https://practicaltypography.com/line-length.html · https://practicaltypography.com/line-spacing.html · https://practicaltypography.com/summary-of-key-rules.html | L6, T5, T6 |
| Wrapping, numerals, container queries | https://developer.mozilla.org/en-US/docs/Web/CSS/text-wrap · https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric · https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries | T8, T10, `craft-responsive` |
| Placeholders are not labels | https://www.nngroup.com/articles/form-design-placeholders/ | A3, I9 |
| Forms, field by field | https://web.dev/learn/forms · https://design-system.service.gov.uk/components/text-input/ | I13 |
| Animation length · response times | https://www.nngroup.com/articles/animation-duration/ · https://www.nngroup.com/articles/response-times-3-important-limits/ | I12, I5 |
| Interaction to Next Paint | https://web.dev/articles/inp | I12 |
| Loading speed and layout shift | https://web.dev/articles/vitals · https://web.dev/articles/lcp · https://web.dev/articles/cls | I26 |
| How much text grows in translation | https://www.w3.org/International/articles/article-text-size | I25, `stress` |
| Right to left | https://www.w3.org/International/questions/qa-html-dir · https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values | I25, `craft-build` |
| Empty states | https://www.nngroup.com/articles/empty-state-interface-design/ | I3 |
| Interface writing | https://primer.style/product/getting-started/foundations/content/ | I14 |

## Visual design systems (when the project has none, or as a tie-breaker)

| Topic | Source | Used by |
| --- | --- | --- |
| Spacing and layout grids | https://m3.material.io/foundations/layout/understanding-layout/spacing | L1, L2 |
| Type scales | https://m3.material.io/styles/typography/type-scale-tokens | T1, T2 |
| Apple platform conventions (native-feeling polish) | https://developer.apple.com/design/human-interface-guidelines/ | feel: "native-app polish" |
| Microsoft Fluent 2 | https://fluent2.microsoft.design/ | Windows-flavoured products |
| Typography craft (measure, line height, caps) | https://practicaltypography.com/ | L6, T5, T6 |
| Layout primitives that don't break | https://every-layout.dev/ | R2, Fix |
| Design tokens format (W3C community group) | https://www.designtokens.org/ | `ground-system`, `system.json` |

## Frameworks — official accessibility and component guidance

| Framework | Source |
| --- | --- |
| Angular (CDK a11y: focus trap, live announcer, focus monitor) | https://material.angular.io/cdk/a11y/overview |
| Vue | https://vuejs.org/guide/best-practices/accessibility.html |
| Svelte (compile-time a11y warnings) | https://svelte.dev/docs/svelte/compiler-warnings |
| Others | the framework's own docs, via `docs/frameworks.md` |

## Tooling

| Topic | Source | Used by |
| --- | --- | --- |
| Chrome DevTools Protocol (Emulation for `viewport` / `--viewport`, Input for the real mouse clicks of `click` and `health --click`, Runtime, Page) | https://chromedevtools.github.io/devtools-protocol/ | `scripts/cdp.mjs`, `scripts/health.mjs`, `loupe:improve` when extending tools |
| DevTools Protocol — Network, Log and Runtime events (failed and blocked requests, WebSocket frames, exceptions) | https://chromedevtools.github.io/devtools-protocol/tot/Network/ · https://chromedevtools.github.io/devtools-protocol/tot/Runtime/ | `scripts/health.mjs`, D6, D8 |
| DevTools Protocol — CSS.forcePseudoState (hover, focus, focus-visible, active without input) | https://chromedevtools.github.io/devtools-protocol/tot/CSS/#method-forcePseudoState | `scripts/components.mjs states`, C7, A7 |
| Storybook stories (args per state) | https://storybook.js.org/docs/writing-stories | prop-driven states in Review, `loupe:explain` |

## Which stage reads what

| Stage | Read before acting |
| --- | --- |
| `stage-critique` | `docs/expert.md`, `docs/rubric.md` and the `craft-*` skills always; one source per component kind in `standards.json`; the row above for any check whose threshold or behaviour is in doubt |
| `stage-fix` | APG pattern for any interactive component being changed; axe rule page for an A-finding; the framework's a11y guide |
| `stage-elicit` (redesign directions) | heuristics, Laws of UX, the matching design-system guidance — cited in each option's rationale |
| `ground-system` | designtokens.org for structure; Material spacing / type scale only as a fallback when the project has no scale |
| `improve` | DevTools Protocol when changing tools; WCAG Understanding docs when changing a11y checks |
