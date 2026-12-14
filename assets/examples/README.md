# Example run — real Loupe output on a synthetic page

Everything here was produced by Loupe's own tools against `bench/fixtures/settings.html`, a synthetic page with planted defects. No real app or user data.

| File | Made by |
| --- | --- |
| `1-review-1440.png`, `1-review-390.png` | `cdp.mjs shot <file> 1440x900` / `390x844` — Review |
| `findings.json` | the critique for that page (validated with `scripts/validate.mjs`) |
| `2-marked-1440.png` | `cdp.mjs mark findings.json settings <file> 1440x900` — numbered, severity-coloured marks drawn on the live page |
| `3-report-1440.png` | `scripts/report.mjs findings.json`, captured with `cdp.mjs shot` |
| `4-gallery-1440.png` | `scripts/gallery.mjs`, captured with `cdp.mjs shot` — with one approve, one deny and one user mark saved through the gallery |
| `5-gallery-findings-1440.png` | the same, `cdp.mjs shot … --scroll 600` — the screenshot beside its findings and the approve / deny controls |

To regenerate: serve `bench/fixtures/` (`python -m http.server 4620`), `cdp.mjs --port 9480 launch http://127.0.0.1:4620/settings.html --headless`, then the commands above; close the browser with `cdp.mjs --port 9480 close`.
