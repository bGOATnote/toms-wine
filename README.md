# Tom’s Wine Cellar

Tom’s wine list as a website: what is on each shelf, how many bottles are left, and which to open next. Large text, big buttons, and one tap to log a bottle.

**Open it:** https://wine.thegoatnote.com (also reachable at https://bgoatnote.github.io/toms-wine/, which forwards there)

## For Tom

- **Best first** lists the wines by rating, grouped like ski runs: Double Black Diamond (4.7 and up), Black Diamond (4.5–4.6), Blue Square (4.2–4.4), Green Circle (under 4.2).
- **By shelf** shows the Left side and the Right side, shelf by shelf, with empty shelves marked.
- **− Drank one** and **+ Add one** change the count. Every change shows a message with **Undo**.
- When the last bottle is gone, the wine moves to **Finished wines** at the bottom. Tap **Bought more** when you restock it.
- **Add a wine**: type the name; if you have had it before, the grape and rating fill in. Pick the shelf number and Left or Right.
- **Edit** changes anything about a wine, or removes it.
- **Vivino** on each wine opens it on Vivino (in the Vivino app if it is installed). When adding a wine, **Look up on Vivino** searches for what you typed so you can copy its rating. Ratings are Vivino ratings out of 5.
- **Pick a bottle for me** picks one of your best-rated bottles and leaves out ones marked “Needs time”.
- **Find a wine** searches names, grapes and years. Type `2R` or `shelf 2 right` to see a shelf.
- **Print this list** prints a table like the paper copy, with empty rows for notes.
- **Settings**: text size (Large, Larger, Largest), printing, Home Screen help, backup.

## For Brandon: one-time setup

1. **On Tom’s iPad/iPhone**: open the link in Safari → Share → **Add to Home Screen**. Use the icon from then on. (Safari clears saved site data after 7 days without a visit; the Home Screen app is exempt.)
2. **Cloud saving** (so his changes reach every device and are kept on GitHub):
   - Make a key: [prefilled GitHub token page](https://github.com/settings/personal-access-tokens/new?name=Tom%E2%80%99s%20Wine%20Cellar&description=Lets%20the%20wine%20site%20save%20changes%20to%20toms-wine&target_name=bGOATnote&expires_in=366&contents=write). Under **Repository access** choose **Only select repositories → toms-wine**. Contents is already **Read and write**. Generate and copy it.
   - On Tom’s device: **Settings → Cloud saving → paste the key → Turn on cloud saving**. The site makes a test save to prove the key works.
   - For his other devices: **Settings → Copy setup link for another device**, text it to him, and he taps it there. The link turns cloud saving on and then removes the key from the address bar.
   - The key only works for this one repository. It expires after a year; when it does, Tom’s changes keep saving on his device and Settings asks for a new key.

Without a key the site still works fully; changes stay on that one device.

## How it works

- `index.html` (markup and styles) and `app.js` (everything else). No build step, no libraries. Font: Atkinson Hyperlegible Next (made by the Braille Institute for low-vision readers; SIL Open Font License, in `fonts/`).
- `wines.json` is the list. One wine per line, so the GitHub history shows each change (“Tom’s cellar: Drank one Caymus 2019”). Brandon can also edit it on GitHub directly.
- Each change is saved on the device first, then sent to GitHub through the contents API. Changes are replayed on top of the newest list, so two devices don’t overwrite each other. With no internet (the cellar), changes wait and go up later.
- `sw.js` lets the site open with no internet.
- Vivino: links only. Vivino has no public API, and its terms forbid automated access and scraping, so the site never fetches from Vivino; Tom opens Vivino himself.
- Undo any change ever made: every save is a commit, so the GitHub history is a full record.

## Checks and release

Every push runs `tests/run.js` in GitHub Actions: logging bottles, undo, add/edit/remove, restocking, search, shelf view, pick, print layout, text sizes on a phone, cloud saving against a fake GitHub (conflicts between devices, no internet, an expired key), backups, WCAG 2.2 AA (axe-core), and a privacy check that the page talks only to itself and api.github.com. The checks use a frozen copy of the list (`tests/fixtures/wines.json`), so Tom’s edits never block a release. See `docs/RELEASE.md` and `CLAUDE.md`.

## The list as transcribed (5 Dec 2026)

From Tom’s printed table with his pen changes (Morisoli-Borges 2R 7→6, Morisoli-Borges 3R and Butala 2018 finished, Dolum 6→5, Turley 2→1) plus the handwritten Zinfandels and Pinot Grigio. Names were corrected to the wineries’ spelling: Morisoli Burges → Morisoli-Borges, Grisby → Grigsby (both Castello di Amorosa single-vineyard Cabernets, like Butala), Elivitte → Elivette (Spring Mountain Vineyard), Dariough → Darioush, Paga → Pago de Carraovejas, Tampranillo → Tempranillo, Vina → Viña Cobos, Amon Ra → Amon-Ra, Dommaine → Domaine. “Needs time” was written beside Dolum 2023 (the youngest wine).
