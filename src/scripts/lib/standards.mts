// Loupe — the published standard behind a finding, in words anyone can read. The one list of
// WCAG 2.2 A and AA; which check covers which requirement is written in docs/rubric.md.
import { readFileSync } from 'node:fs'

export interface StandardInfo {
  name: string
  says: string
  url: string
}

export interface FindingStandardInput {
  sc?: string | null
  evidence?: {
    source?: unknown
    rule?: unknown
    rubric?: string | null
    measured?: unknown
  } | null
}

const PAGE = 'https://www.w3.org/WAI/WCAG22/Understanding/'

/** Requirement → [its page, what it asks]. 4.1.1 was removed in 2.2. */
export const WCAG: Record<string, [string, string]> = {
  '1.1.1': ['non-text-content', 'pictures have a description'],
  '1.2.1': ['audio-only-and-video-only-prerecorded', 'recordings have a text version'],
  '1.2.2': ['captions-prerecorded', 'videos have captions'],
  '1.2.3': ['audio-description-or-media-alternative-prerecorded', 'what a video shows is also told'],
  '1.2.4': ['captions-live', 'live video has captions'],
  '1.2.5': ['audio-description-prerecorded', 'videos have audio description'],
  '1.3.1': ['info-and-relationships', 'the structure is in the code'],
  '1.3.2': ['meaningful-sequence', 'the reading order makes sense'],
  '1.3.3': ['sensory-characteristics', 'instructions don’t rely on shape or place'],
  '1.3.4': ['orientation', 'it works both ways up'],
  '1.3.5': ['identify-input-purpose', 'personal fields can fill themselves in'],
  '1.4.1': ['use-of-color', 'colour is not the only sign'],
  '1.4.2': ['audio-control', 'sound can be stopped'],
  '1.4.3': ['contrast-minimum', 'text stands out from its background'],
  '1.4.4': ['resize-text', 'text can be enlarged'],
  '1.4.5': ['images-of-text', 'words are text, not a picture'],
  '1.4.10': ['reflow', 'no sideways scrolling when enlarged'],
  '1.4.11': ['non-text-contrast', 'controls stand out'],
  '1.4.12': ['text-spacing', 'wider text spacing fits'],
  '1.4.13': ['content-on-hover-or-focus', 'pop-ups can be read and closed'],
  '2.1.1': ['keyboard', 'everything works by keyboard'],
  '2.1.2': ['no-keyboard-trap', 'the keyboard never gets stuck'],
  '2.1.4': ['character-key-shortcuts', 'one-letter shortcuts can be turned off'],
  '2.2.1': ['timing-adjustable', 'time limits can be extended'],
  '2.2.2': ['pause-stop-hide', 'movement can be paused'],
  '2.3.1': ['three-flashes-or-below-threshold', 'nothing flashes fast'],
  '2.4.1': ['bypass-blocks', 'the menu can be skipped'],
  '2.4.2': ['page-titled', 'every page has a title'],
  '2.4.3': ['focus-order', 'the keyboard order makes sense'],
  '2.4.4': ['link-purpose-in-context', 'links say where they go'],
  '2.4.5': ['multiple-ways', 'there is more than one way to a page'],
  '2.4.6': ['headings-and-labels', 'headings and labels say what they are for'],
  '2.4.7': ['focus-visible', 'the keyboard’s place can be seen'],
  '2.4.11': ['focus-not-obscured-minimum', 'the keyboard’s place is not covered'],
  '2.5.1': ['pointer-gestures', 'a simple press does what a gesture does'],
  '2.5.2': ['pointer-cancellation', 'a press can be taken back'],
  '2.5.3': ['label-in-name', 'the spoken name matches the label'],
  '2.5.4': ['motion-actuation', 'shaking or tilting is never needed'],
  '2.5.7': ['dragging-movements', 'dragging is never needed'],
  '2.5.8': ['target-size-minimum', 'controls are big enough to press'],
  '3.1.1': ['language-of-page', 'the page says its language'],
  '3.1.2': ['language-of-parts', 'words in another language say so'],
  '3.2.1': ['on-focus', 'reaching a control changes nothing'],
  '3.2.2': ['on-input', 'filling in a field springs no surprise'],
  '3.2.3': ['consistent-navigation', 'menus stay in the same order'],
  '3.2.4': ['consistent-identification', 'the same thing has the same name'],
  '3.2.6': ['consistent-help', 'help is always in the same place'],
  '3.3.1': ['error-identification', 'errors are said in words'],
  '3.3.2': ['labels-or-instructions', 'fields have labels'],
  '3.3.3': ['error-suggestion', 'errors say how to fix them'],
  '3.3.4': ['error-prevention-legal-financial-data', 'important steps can be checked or undone'],
  '3.3.7': ['redundant-entry', 'nothing is asked twice'],
  '3.3.8': ['accessible-authentication-minimum', 'signing in needs no puzzle'],
  '4.1.2': ['name-role-value', 'controls have a name'],
  '4.1.3': ['status-messages', 'changes are announced'],
}

export const wcag = (sc: string): StandardInfo | null =>
  WCAG[sc] ? { name: `WCAG ${sc}`, says: WCAG[sc][1], url: `${PAGE}${WCAG[sc][0]}.html` } : null

let checks: Map<string, string[]> | null = null

/** Rubric check → the requirements it covers, as its row in docs/rubric.md says. */
export function requirementsOf(id: string): string[] {
  if (!checks) {
    const rubric = readFileSync(new URL('../../docs/rubric.md', import.meta.url), 'utf8')
    checks = new Map(
      [...rubric.matchAll(/^\| (A\d+) \|[^|]*\|([^|]*)\|/gm)].map((m) => [
        m[1],
        (m[2].match(/\d\.\d\.\d+/g) ?? []).filter((n) => Boolean(WCAG[n])),
      ]),
    )
  }
  return checks.get(id) ?? []
}

/** Requirement → the rubric check that covers it. */
export const checkFor = (sc: string): string | null => {
  requirementsOf('A1')
  return [...checks!].find(([, all]) => all.includes(sc))?.[0] ?? null
}

const PLACES: readonly [RegExp, string][] = [
  [/\/WAI\/ARIA\/apg/, 'ARIA Authoring Practices'],
  [/nngroup\.com/, 'Nielsen Norman Group'],
  [/design-system\.service\.gov\.uk/, 'GOV.UK Design System'],
  [/practicaltypography/, 'Practical Typography'],
  [/m3\.material/, 'Material 3'],
  [/carbondesignsystem/, 'Carbon'],
  [/primer\.style/, 'GitHub Primer'],
  [/deceptive\.design/, 'Deceptive Patterns'],
  [/lawsofux/, 'Laws of UX'],
  [/baymard/, 'Baymard'],
  [/web\.dev/, 'web.dev'],
  [/dequeuniversity/, 'axe'],
  [/developer\.mozilla/, 'MDN'],
]

/** What a finding rests on: { name, says, url }, or null when it is Loupe's own judgement. */
export function standardOf(f: FindingStandardInput | null | undefined): StandardInfo | null {
  const e = f?.evidence ?? {}
  const url =
    [e.source, e.rule]
      .map((x) => /https?:\/\/[^\s)"<>]+/.exec(String(x ?? ''))?.[0])
      .find(Boolean) ?? ''
  const page = /WCAG2\d\/Understanding\/([\w-]+)/.exec(url)?.[1]
  const own = /^A\d+$/.test(e.rubric ?? '') ? requirementsOf(e.rubric!) : []
  const candidates = [
    f?.sc,
    Object.keys(WCAG).find((n) => Boolean(page && WCAG[n][0] === page)),
    ...[e.rule, e.source, e.measured].flatMap(
      (x) => String(x ?? '').match(/(?<![\d.])\d\.\d\.\d{1,2}(?![\d.]*\d)/g) ?? [],
    ),
  ]
  const named = candidates.find((n): n is string => Boolean(n && WCAG[n]))
  // One check can cover several requirements; without a word on which, only a sole one is named.
  const sc = named ?? (own.length === 1 ? own[0] : null)
  if (sc) return wcag(sc)
  const place = PLACES.find(([re]) => re.test(url))
  if (place) return { name: place[1], says: '', url }
  return own.length ? { name: 'WCAG 2.2', says: '', url: PAGE } : null
}
