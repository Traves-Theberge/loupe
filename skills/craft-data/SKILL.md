---
name: craft-data
description: Loupe craft — Tables, charts and dashboards. Judge and improve whether data can be found, compared and acted on, and whether each chart is the right one and honest. Load when a screen has a table, a chart, metrics or a dashboard.
user-invocable: false
disable-slash-command: true
---
Provider runtime: follow [docs/providers.md](../../docs/providers.md) before using host tools, paths, or another Loupe skill.


# Craft · Data

Data is on screen to answer a question. Write the question down first; if the screen doesn't answer it at a glance, that is the finding.

The project's own system (`.loupe/system.json`) wins over every number here. Open the source before resting a finding on it, and put its URL in `evidence.source`.

## Judge

| Look for | Threshold and how to measure | Rubric | Source |
| --- | --- | --- | --- |
| **Tables serve four jobs** — find a record, compare, view or edit one, act on several | try each job that applies | I24 | https://www.nngroup.com/articles/data-tables/ |
| **First column is a name** | something people recognise, not a generated id | I24 | https://www.nngroup.com/articles/data-tables/ |
| **Place is kept** | header row (and first column, when it is wide) stays in view; light borders, stripes or a row hover guide the eye | I24 | https://www.nngroup.com/articles/data-tables/ |
| **Numbers compare** | right-aligned, tabular numerals, same decimals, the unit in the header | T8 | https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric |
| **Real table markup** | `th` with `scope`; a sorted column says so with `aria-sort` | A9, I11 | https://www.w3.org/WAI/tutorials/tables/ |
| **Actions are visible** | not only on hover; the bar for several rows says how many are selected | I24 | https://www.nngroup.com/articles/data-tables/ |
| **Right chart** | compare: bars; over time: a line; related: a scatterplot. Length and position read well; angle, area and 3D don't | I23 | https://www.nngroup.com/articles/dashboards-preattentive/ |
| **Honest scale** | bars start at zero; a cut axis is marked; the same colour means the same series on every chart | I23 | craft |
| **Says what it shows** | a title with the takeaway or the question, units and period; when it was updated only if old data would mislead | I23 | https://www.nngroup.com/articles/choosing-chart-types/ |
| **Not by colour alone** | label lines directly, or add a shape or pattern | A11 | https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html |
| **Readable without seeing it** | a short text alternative, plus the numbers in a table or text | A4 | https://www.w3.org/WAI/tutorials/images/complex/ |
| **A number in context** | against a target, the last period or a normal range; 42 alone says nothing | I23 | https://www.nngroup.com/articles/choosing-chart-types/ |
| **Every state** | loading, none yet, no match, partial, failed and stale each look different; zero is not "no data" | I3 | https://www.nngroup.com/articles/empty-state-interface-design/ |

## With no chart theme of its own

Straight lines between points, square marks, and a mark on any point that stands alone, so a gap in the data never hides it. Fewer tiles: a number nobody acts on goes (X10).

## On a phone

- A list of rows with two or three key values, and the rest on tap (L10). If people compare across columns, keep the table and freeze the first column.
- Fewer ticks, labels on the line, and no value that needs hover.

## Fix

- Remove gridlines, borders and legends until something is missed.
- Sort by what matters most, not by the order the data arrived in.
- Use the project's chart library and its theme; don't draw your own.
