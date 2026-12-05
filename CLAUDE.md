# Tom’s Wine Cellar

Wine list website for Brandon’s friend Tom (in his 70s, a skier). Live at https://wine.thegoatnote.com (GitHub Pages custom domain; DNS is a CNAME `wine` → `bgoatnote.github.io` in GoDaddy). Static site on GitHub Pages; no server, no build step. Tom edits the list on the site itself; changes are saved to `wines.json` in this repo through the GitHub contents API.

## Files
- `index.html`: markup and CSS. `app.js`: the app. `sw.js`: offline. `wines.json`: Tom’s live list (Tom’s edits commit to it; never reset it).
- `tests/run.js`: release checks. `tests/fixtures/wines.json`: frozen copy the checks use. Change the fixture only when changing the checks.

## Before any push
- Serve the repo root on port 8768 and run `node tests/run.js` from `tests/` (after `npm install`). It must print `ALL CHECKS PASSED`.
- CI runs the same checks; the site deploys only if they pass. Never deploy around a failing check.
- For any visual change, look at screenshots at 390px, 820px (iPad) and desktop, and at the Largest text size.
- Pull before pushing: Tom’s edits land on `main` as commits from his device at any time.
- When `app.js` changes, bump `app.js?v=N` in `index.html` and in `sw.js` (FILES and CACHE). GitHub Pages lets browsers keep files for 10 minutes.

## Saving (do not break)
- Every change is an operation (`adj`, `put`, `set`, `del`, `all`) stored in localStorage first, then sent to GitHub and replayed on the newest `wines.json`. A 409 means another device saved: pull and replay, never overwrite.
- Every change must have an Undo (the inverse operation) and a plain-language message.
- `wines.json` keeps one wine per line (`docText`). Unknown fields are dropped by `cleanWine`; add new fields there and in the form.
- The GitHub key is a fine-grained token limited to this repo, stored only on Tom’s devices. Never commit a key, log it, or put it anywhere but localStorage.

## Privacy and security
- The page may contact only its own site and `api.github.com`. No CDNs, analytics, fonts from elsewhere or trackers. `noindex` stays on.
- Vivino is links only (`vivinoUrl`). Vivino has no public API and its terms forbid automated access and scraping: never fetch, scrape or schedule jobs against Vivino.
- Keep the Content-Security-Policy meta tag; `script-src 'self'` means no inline scripts or inline event handlers.
- Text from `wines.json`, the form or a backup file goes through `esc()` before it reaches `innerHTML`.

## Design rules for Tom
- Base text 20px (Large), 23px, 26px; text contrast 7:1 or more; tap targets 44px or more (aim for 48px+).
- Words on every button. No icon-only controls, no timers, no hidden gestures, no browser alert/confirm dialogs.
- Plain words: “Drank one”, “Bought more”, “Shelf 2 · Right”. No jargon on Tom’s screens; GitHub words only in the “Cloud saving (set up by Brandon)” box.
- Ski theme: rating groups use trail signs (green circle, blue square, black diamond, double black diamond). Keep it light; the list comes first.
- WCAG 2.2 AA must pass.
