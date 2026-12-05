# Release checklist

## Automated (every push, in CI)
- [ ] The live `wines.json` parses; every wine has an id, name, bottle count, shelf like `2R`, rating 0–5 and a sensible year
- [ ] Header totals; best-first groups (ski trail signs); finished wines tucked away
- [ ] Drank one / Add one / Undo; last bottle moves to Finished and back; changes survive a reload
- [ ] Add a wine (name fills grape and rating, shelf needs a side, same wine on same shelf adds bottles), edit, refuse bad values, remove with confirm, undo, Bought more
- [ ] Search by name, grape, accents, shelf (`2R`, `shelf 4 left`); Whites filter; empty shelves; Add here
- [ ] Pick a bottle: in-stock, rated 4.3+, never “Needs time”; Open it logs a bottle
- [ ] Tap targets 44px+; Largest text does not overflow a 390px phone; text size remembered; iPad two columns
- [ ] Print shows only the table: wines in stock plus 6 blank rows
- [ ] Cloud saving: setup link, batched saves, another device’s change kept, no internet then back online, expired key, read-only key, mistyped key
- [ ] Backup file saves the whole list and loads back; a wrong file is refused; names with code show as text
- [ ] WCAG 2.2 AA (axe-core) on both views, the form, settings and the pick window
- [ ] Page contacts only its own site and api.github.com; CSP in force; no page errors

## By Brandon, on Tom’s device
- [ ] Add to Home Screen in Safari; open from the icon; Settings shows “You are using the Home Screen app”
- [ ] Turn on cloud saving (Settings), check the status says Saved and a commit appears on GitHub
- [ ] Pick the text size with Tom watching
- [ ] Have Tom log one bottle and undo it, and add one wine
- [ ] Copy the setup link for any other device he uses
