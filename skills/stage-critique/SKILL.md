---
name: stage-critique
description: Loupe stage 3. Judge each captured screen on nine axes (layout, typography/hierarchy, colour/contrast/polish, responsiveness, intent, over-complexity, dead behaviour, fit with the design system and references, accessibility), rate every finding, tie it to an element selector and a concrete fix, and write findings.json.
user-invocable: false
---

# Critique

Judge against this run's instructions (`run.json`), then the project's own design system and the chosen references — the brief's and any attached to this run — first, then general craft. Be harsh and specific; also name what works, briefly. **Cite the yardstick**: a finding about a value names the token or rule it breaks (`spacing scale has 12 and 16, not 14 — system.json`), a finding about style names the reference trait (`Linear ref: 44px rows`).

**Use the evidence the tools already gathered** — `inventory-<screen>.json` → `suspicious` seeds D1/D2/X1 candidates (verify each by a safe `cdp click`); `a11y-<screen>.json` → A-findings; `cdp styles --tokens` → S1; `cdp measure` → L1–L3 with numbers. **Look up what you're unsure of** in `${CLAUDE_PLUGIN_ROOT}/docs/references.md` — the authoritative source for each check (WCAG Understanding pages, ARIA Authoring Practices, heuristics, platform guidelines) — and cite it in `evidence.source`. Never quote a threshold from memory when it matters.

**Use the rubric.** Load `${CLAUDE_PLUGIN_ROOT}/docs/rubric.md` — numbered checks per axis (L layout, T type, C colour, R responsive, I intent, X complexity, D dead behaviour, S system & references, A accessibility), each with a threshold, a way to measure it and a default severity. Walk it for every screen; cite the rule id in `evidence.rubric`. In **a11y** mode run `cdp.mjs a11y <run>/a11y-<screen>.json` on each screen and turn its results into A-findings (contrast, names, alt, targets, focus order and visibility, structure); on primary screens run it in every audit.

## The nine axes

The `axis` value is exactly one of `layout`, `typography`, `colour`, `responsive`, `intent`, `complexity`, `dead`, `system`, `a11y` — the one its rubric id belongs to (`docs/rubric.md`); `validate.mjs` rejects anything else.

1. **Layout & alignment** — broken grids, overlaps, stray horizontal scroll, edges that don't line up, inconsistent padding/margins/gaps, poor balance, dead space.
2. **Typography & hierarchy** — type scale, line height, truncation and wrapping, casing; does the primary action and the heading win, does secondary copy recede.
3. **Colour, contrast & polish** — WCAG AA (4.5:1 body, 3:1 large/UI), token consistency, radius harmony, shadow depth, breathing room, more than one loud element.
4. **Responsiveness & clipping** — at mobile and desktop: cut-off content, cramped flex/grid items, squashed media, unreachable controls.
5. **Intent & completeness** — the user's request and earlier feedback; standing decisions honoured.
6. **Over-complexity** — more controls, fields, boxes, borders, rules or helper sentences than the job needs; the same choice in two places; nested boxes and double headers; rarely-used options always open.
7. **Dead behaviour** — controls that do nothing, links to nowhere, wrong counts, unreachable or contradictory states, hover affordances on inert things, copy that describes UI that doesn't exist. Verify by (safe) clicking.
8. **System & reference fit** — off-scale values from `cdp.mjs styles --tokens` (spacing, radii, type sizes, colours not in the palette), one-off components where a shared one exists, a documented rule broken, and gaps against the *borrow* list of the chosen references. Group repeated drift into one finding with a count ("14px gap ×16 — not on the scale").
9. **Accessibility** — WCAG 2.2 AA, measured with `cdp a11y`: contrast, accessible names, alt text, target size, focus order and visibility, structure (rubric A-checks).

## Severity

- **high** — broken, misleading, inaccessible, or blocks the task.
- **medium** — clearly wrong or unpolished; a user would notice.
- **low** — refinement.

## Writing findings

Each finding: one defect, observable on a screenshot, with a fix you could implement now. Bad: "spacing is inconsistent". Good: "28px above *Network* vs 16px above *Shell*; use the 28px section gap for both (`FormSection` in form.tsx)."

Write `<run>/findings.json`:

```json
{
  "run": "20261214-0130-settings",
  "mode": "audit",
  "request": "the user's words",
  "screens": [
    { "id": "settings-safety", "name": "Settings › Safety", "route": "#/settings", "state": "default",
      "shots": { "1440": "shots/settings-safety-1440.png", "390": "shots/settings-safety-390.png" },
      "works": ["Clear section rail", "Rows read in one line each"] }
  ],
  "findings": [
    { "id": "F1", "screen": "settings-safety", "viewport": "1440", "axis": "layout", "severity": "medium",
      "title": "Uneven gap between groups",
      "detail": "28px above Network, 16px above Shell.",
      "selector": "section:has(h3:contains('Network'))",
      "fix": "Use the 28px section gap for both.",
      "evidence": { "rubric": "L2", "source": null, "rule": "section gap 28px — system.json spacing", "reference": null, "measured": "28 vs 16" },
      "status": "open" }
  ]
}
```

`selector` is a CSS selector the `mark` command can resolve (no `:contains` — use an id, a data attribute, a class chain, or `text=<exact text>` which `mark` resolves to the smallest element containing that text). Omit it for whole-screen findings. `status`: `open` → `approved` / `declined` (Elicit) → `fixed` / `wontfix` (Fix). Optional booleans: `needsDecision` (a call only the user or owner can make — give your recommendation in `fix`) and `regression` (verify mode). A screen's `id` includes its state (`settings-safety`, `editor-create-empty`); shots are `shots/<screen-id>[-part]-<width>.png`.

**Validate before handing on**: `node "${CLAUDE_PLUGIN_ROOT}/scripts/validate.mjs" <run>/findings.json` — fix every error (missing fields, bad ids, no rubric citation, `:contains` selectors) before Summary.

In **verify** mode, compare with the previous run's findings: mark each old finding `fixed` or still `open`, and add regressions as new findings flagged `"regression": true`.
