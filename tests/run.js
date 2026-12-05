// Tom's Wine Cellar release checks. Every check must pass before the site deploys.
// Usage: serve the repo root on BASE (default http://localhost:8768), then `node run.js` in this folder.
// GitHub is never contacted: a fake GitHub (below) stands in for api.github.com.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:8768';
// The checks use a frozen copy of Tom's list (fixtures/wines.json), so they keep passing as he edits the real one.
const SEED = fs.readFileSync(path.join(__dirname, 'fixtures', 'wines.json'), 'utf8');
const LIVE = fs.readFileSync(path.join(__dirname, '..', 'wines.json'), 'utf8');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const KEY = 'github_pat_' + 'A1b2C3d4E5'.repeat(4);

const failures = [];
let current = '';
const fail = msg => { failures.push(`${current}: ${msg}`); console.log(`  FAIL ${msg}`); };
const ok = msg => console.log(`  ok   ${msg}`);
const check = (cond, msg) => (cond ? ok(msg) : fail(msg));
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(100); } return false; }

// A tiny stand-in for the GitHub contents API.
function fakeGitHub(opts = {}) {
  return { text: SEED, sha: 'sha0', n: 0, puts: [], token: KEY, readOnly: false, offline: false, gets: 0, ...opts };
}
async function newPage(browser, opts = {}) {
  const gh = opts.gh || fakeGitHub();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true, ...(opts.ctx || {}) });
  const page = await ctx.newPage();
  page.errors = [];
  page.hosts = new Set();
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy|Refused to/.test(m.text())) page.errors.push('CSP: ' + m.text()); });
  page.on('request', r => page.hosts.add(new URL(r.url()).host));
  await ctx.route('https://api.github.com/**', async r => {
    const req = r.request();
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,PUT', 'access-control-expose-headers': 'x-ratelimit-remaining', 'content-type': 'application/json' };
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    if (gh.offline) return r.abort('internetdisconnected');
    const auth = req.headers().authorization;
    const u = new URL(req.url());
    if (!u.pathname.endsWith('/contents/wines.json')) return r.fulfill({ status: 404, headers: h, body: '{}' });
    if (req.method() === 'GET') {
      gh.gets++;
      if (auth && auth !== 'Bearer ' + gh.token) return r.fulfill({ status: 401, headers: h, body: '{}' });
      return r.fulfill({ status: 200, headers: h, body: JSON.stringify({ sha: gh.sha, content: Buffer.from(gh.text).toString('base64') }) });
    }
    if (req.method() === 'PUT') {
      if (auth !== 'Bearer ' + gh.token) return r.fulfill({ status: 401, headers: h, body: '{}' });
      if (gh.readOnly) return r.fulfill({ status: 403, headers: h, body: '{}' });
      const b = JSON.parse(req.postData());
      if (b.sha !== gh.sha) return r.fulfill({ status: 409, headers: h, body: '{}' });
      gh.text = Buffer.from(b.content, 'base64').toString('utf8');
      gh.sha = 'sha' + (++gh.n);
      gh.puts.push(b.message);
      return r.fulfill({ status: 200, headers: h, body: JSON.stringify({ content: { sha: gh.sha } }) });
    }
    return r.fulfill({ status: 405, headers: h, body: '{}' });
  });
  await ctx.route(BASE + '/wines.json*', r => r.fulfill({ status: 200, contentType: 'application/json', body: SEED }));
  page.gh = gh;
  await page.goto(BASE + '/index.html' + (opts.hash || ''));
  await page.waitForSelector('.card');
  await sleep(300);
  return page;
}
const remote = gh => JSON.parse(gh.text);
const rw = (gh, name, vintage) => remote(gh).wines.find(w => w.name === name && w.vintage === vintage);
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cardOf = (page, name, year) => page.locator('article.card').filter({ has: page.locator('h3.name', { hasText: new RegExp('^' + reEsc(name + (year ? ' ' + year : '')) + '$') }) });
const bottlesOf = async (page, name, year) => (await cardOf(page, name, year).count()) ? +(await cardOf(page, name, year).first().locator('.countbox b').textContent()) : 0;
async function axe(page, where) {
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(AXE); // evaluate: the page's CSP rightly blocks injected script tags
  const res = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }));
  const v = res.violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(' ')}`);
  check(!v.length, `WCAG 2.2 AA on ${where}` + (v.length ? ' — ' + v.join('; ') : ''));
}

async function checkData() {
  current = 'Data (the live wines.json)';
  let d = null;
  try { d = JSON.parse(LIVE); } catch (e) { fail('wines.json is not valid JSON: ' + e.message); return; }
  check(Array.isArray(d.wines) && d.wines.length > 0, `wines.json parses (${d.wines.length} entries)`);
  const ids = new Set(d.wines.map(w => w.id));
  check(ids.size === d.wines.length, 'every wine has its own id');
  const bad = d.wines.filter(w => !w.name || !(w.bottles >= 0) || (w.shelf && !/^\d{1,2}[LR]$/.test(w.shelf)) || (w.rating != null && !(w.rating >= 0 && w.rating <= 5)) || (w.vintage != null && !(w.vintage >= 1900 && w.vintage <= 2100)));
  check(!bad.length, 'every wine has a name, a bottle count, a shelf like 2R, a rating 0–5 and a sensible year' + (bad.length ? ': ' + bad.map(w => w.name).join(', ') : ''));
}

async function checkLoad(browser) {
  current = 'Load';
  const p = await newPage(browser);
  check((await p.textContent('#stats')).trim() === '72 bottles · 25 different wines', 'header counts 72 bottles and 25 different wines');
  const groups = await p.$$eval('.group-h', hs => hs.map(h => h.textContent.trim()));
  check(/^Double Black Diamond/.test(groups[0]) && /^Black Diamond/.test(groups[1]) && /^Blue Square/.test(groups[2]) && /^Green Circle/.test(groups[3]), 'best-first view groups wines from Double Black Diamond down to Green Circle');
  check((await p.textContent('article.card h3')).trim() === 'Morisoli-Borges 2017', 'the top-rated wine (Morisoli-Borges 2017) is first');
  check(await p.isVisible('details.finished') && /\(2\)/.test(await p.textContent('details.finished summary')), 'two finished wines are tucked away under “Finished wines”');
  check((await p.textContent('#syncText')).trim() === 'Saved', 'status says Saved');
  const viv = await p.$eval('article.card a[href*="vivino.com"]', a => ({ href: a.href, target: a.target, rel: a.rel }));
  check(viv.href === 'https://www.vivino.com/search/wines?q=Morisoli-Borges%20Cabernet%202017' && viv.target === '_blank' && /noopener/.test(viv.rel), 'each wine has a Vivino button that searches Vivino for it in a new tab');
  check(await p.$$eval('article.card', cs => cs.every(c => c.querySelector('a[href^="https://www.vivino.com/search/wines?q="]'))), 'every wine card has its Vivino button');
  check(!p.errors.length, 'no page errors' + (p.errors.length ? ': ' + p.errors.join(' | ') : ''));
  await axe(p, 'best-first view');
  await p.click('[data-view="shelf"]');
  await axe(p, 'by-shelf view');
  await p.context().close();
}

async function checkDrink(browser) {
  current = 'Drank one / Add one / Undo';
  const p = await newPage(browser);
  await cardOf(p, 'Butala', 2021).locator('[data-act="drink"]').click();
  check(await bottlesOf(p, 'Butala', 2021) === 5, 'Drank one takes Butala 2021 from 6 to 5');
  check(/5 bottles left/.test(await p.textContent('#toast')), 'a message confirms it and offers Undo');
  await p.click('#toast [data-act="undo"]');
  check(await bottlesOf(p, 'Butala', 2021) === 6, 'Undo puts the bottle back');
  await cardOf(p, 'Caymus', 2019).locator('[data-act="drink"]').click();
  check(await cardOf(p, 'Caymus', 2019).count() === 0, 'drinking the last Caymus 2019 takes it off the list');
  check(/last Caymus 2019/.test(await p.textContent('#toast')), 'the message says it was the last bottle');
  check(/\(3\)/.test(await p.textContent('details.finished summary')), 'it moves to Finished wines');
  await p.click('#toast [data-act="undo"]');
  check(await bottlesOf(p, 'Caymus', 2019) === 1, 'Undo brings it back with 1 bottle');
  await cardOf(p, 'Hero').locator('[data-act="more"]').click();
  check(await bottlesOf(p, 'Hero') === 3, 'Add one takes Hero from 2 to 3');
  await cardOf(p, 'Dolum', 2023).locator('[data-act="drink"]').click();
  await p.reload();
  await p.waitForSelector('.card');
  check(await bottlesOf(p, 'Dolum', 2023) === 4 && await bottlesOf(p, 'Hero') === 3, 'changes are still there after closing and reopening');
  check((await p.textContent('#stats')).trim() === '72 bottles · 25 different wines', 'header total updates (−1 Dolum, +1 Hero)');
  await p.context().close();
}

async function checkForm(browser) {
  current = 'Add and edit';
  const p = await newPage(browser);
  await p.click('.controls [data-act="add"]');
  check(await p.evaluate(() => document.activeElement.id) === 'f-name', 'Add a wine opens with the cursor in the name box');
  await axe(p, 'the add form');
  await p.click('#modal [data-act="save"]');
  check(/name/i.test(await p.textContent('#e-name')) && await p.evaluate(() => document.activeElement.id) === 'f-name', 'saving with no name explains what is missing');
  await p.fill('#f-name', 'Butala');
  await p.dispatchEvent('#f-name', 'change');
  check(await p.inputValue('#f-grape') === 'Cabernet' && await p.inputValue('#f-rating') === '4.5', 'typing a known name fills in its grape and rating');
  await p.fill('#f-year', '2022');
  check(await p.getAttribute('#f-vivino', 'href') === 'https://www.vivino.com/search/wines?q=Butala%20Cabernet%202022', '“Look up on Vivino” follows what Tom typed (Butala Cabernet 2022)');
  await p.fill('#f-year', '2022');
  await p.click('#modal [data-act="step"][data-for="f-bottles"][data-d="1"]');
  await p.click('#modal [data-act="step"][data-for="f-bottles"][data-d="1"]');
  await p.click('#modal input[name="sn"][value="6"] + span');
  await p.click('#modal [data-act="save"]');
  check(/Left or Right/.test(await p.textContent('#e-shelf')), 'a shelf number with no side asks for Left or Right');
  await p.click('#modal input[name="ss"][value="L"] + span');
  await p.click('#modal [data-act="save"]');
  check(await bottlesOf(p, 'Butala', 2022) === 3, 'the new wine shows with 3 bottles');
  check(/Shelf 6 · Left/.test(await cardOf(p, 'Butala', 2022).textContent()), 'on Shelf 6 · Left');
  check((await p.textContent('#stats')).trim() === '75 bottles · 26 different wines', 'header total goes to 75 bottles');
  // Same wine, year and shelf again: bottles are added to it, not listed twice.
  await p.click('.controls [data-act="add"]');
  await p.fill('#f-name', 'butala');
  await p.fill('#f-year', '2021');
  await p.click('#modal input[name="sn"][value="3"] + span');
  await p.click('#modal input[name="ss"][value="R"] + span');
  await p.click('#modal [data-act="save"]');
  check(await bottlesOf(p, 'Butala', 2021) === 7 && await cardOf(p, 'Butala', 2021).count() === 1, 'adding a wine that is already on that shelf adds to its count (6 + 1 = 7), no copy');
  // Edit
  await cardOf(p, 'Dolum', 2023).locator('[data-act="edit"]').click();
  await p.fill('#f-note', 'Needs time, try in 2027');
  await p.fill('#f-rating', '4.4');
  await p.click('#modal [data-act="save"]');
  const dol = await cardOf(p, 'Dolum', 2023).textContent();
  check(/try in 2027/.test(dol) && /4\.4/.test(dol), 'editing saves the new note and rating');
  await cardOf(p, 'Dolum', 2023).locator('[data-act="edit"]').click();
  await p.fill('#f-rating', '7');
  await p.click('#modal [data-act="save"]');
  check(/0 to 5/.test(await p.textContent('#e-rating')), 'a rating above 5 is refused with an explanation');
  await p.click('#modal [data-act="close"]');
  // Remove, then undo
  await cardOf(p, 'Hero').locator('[data-act="edit"]').click();
  await p.click('#modal [data-act="remove"]');
  check(/Drank one/.test(await p.textContent('#modal')), 'Remove asks first and points to “Drank one” for logging a bottle');
  await p.click('#modal [data-act="yes"]');
  check(await cardOf(p, 'Hero').count() === 0, 'the wine is removed');
  await p.click('#toast [data-act="undo"]');
  check(await bottlesOf(p, 'Hero') === 2, 'Undo restores it');
  // Restock a finished wine
  await p.click('details.finished summary');
  await p.click('details.finished [data-act="restock"] >> nth=0');
  check(/Bought more/.test(await p.textContent('#mh')) && await p.inputValue('#f-bottles') === '1', '“Bought more” opens the wine with 1 bottle ready');
  await p.click('#modal [data-act="step"][data-for="f-bottles"][data-d="1"]');
  await p.click('#modal [data-act="save"]');
  const back = await p.evaluate(() => window.TW_TEST.doc.wines.filter(w => w.name === 'Morisoli-Borges' || (w.name === 'Butala' && w.vintage === 2018)).map(w => w.bottles));
  check(back.includes(2), 'the restocked wine is back on the list with 2 bottles');
  check(!p.errors.length, 'no page errors' + (p.errors.length ? ': ' + p.errors.join(' | ') : ''));
  await p.context().close();
}

async function checkFind(browser) {
  current = 'Find and filter';
  const p = await newPage(browser);
  const names = async () => p.$$eval('#list article.card h3', hs => hs.map(h => h.textContent.trim()));
  await p.fill('#q', 'butala');
  await sleep(300);
  check(JSON.stringify((await names()).sort()) === JSON.stringify(['Butala 2019', 'Butala 2021']), '“butala” finds Butala 2019 and 2021 (2018 is finished)');
  await p.fill('#q', '2R');
  await sleep(300);
  check(JSON.stringify((await names()).sort()) === JSON.stringify(['Hubba 2023', 'Morisoli-Borges 2017']), '“2R” finds what is on Shelf 2 · Right');
  await p.fill('#q', 'shelf 4 left');
  await sleep(300);
  check((await names()).length === 4, '“shelf 4 left” finds the 4 wines on Shelf 4 · Left');
  await p.fill('#q', 'zin');
  await sleep(300);
  check((await names()).length === 3, '“zin” finds the 3 Zinfandels');
  await p.fill('#q', 'vina');
  await sleep(300);
  check((await names()).join() === 'Viña Cobos 2018', '“vina” finds Viña Cobos (accents do not matter)');
  await p.fill('#q', 'qqq');
  await sleep(300);
  check(/No bottles match/.test(await p.textContent('#list')), 'no match says so and offers “Show all wines”');
  await p.click('[data-act="showall"]');
  check((await names()).length === 26, '“Show all wines” clears the search');
  await p.click('[data-type="white"]');
  check(JSON.stringify((await names()).sort()) === JSON.stringify(['Domaine 2000', 'Pinot Grigio', 'Silver Oak 2025']), 'the Whites button shows only the 3 whites');
  await p.click('[data-type="all"]');
  await p.click('[data-view="shelf"]');
  const shelves = await p.$$eval('.shelf-h', hs => hs.length);
  check(shelves === 12, 'by-shelf view shows shelves 1–6 on the Left and on the Right');
  check(/Empty shelf/.test(await p.textContent('#list')), 'an empty shelf (6 Left) says so, with “Add a wine here”');
  await p.click('.empty-shelf [data-act="addhere"]');
  check(await p.isChecked('#modal input[name="sn"][value="6"]') && await p.isChecked('#modal input[name="ss"][value="L"]'), '“Add a wine here” fills in that shelf');
  await p.click('#modal [data-act="close"]');
  // Pick a bottle
  let sawDolum = false, low = false;
  for (let i = 0; i < 25; i++) {
    await p.click('.controls [data-act="pick"]');
    const t = await p.textContent('#modal .pickcard h3');
    if (/Dolum/.test(t)) sawDolum = true;
    const w = await p.evaluate(n => window.TW_TEST.doc.wines.find(x => (x.name + (x.vintage ? ' ' + x.vintage : '')) === n), t.trim());
    if (!w || w.rating < 4.3 || w.bottles < 1) low = true;
    await p.click('#modal [data-act="close"]');
  }
  check(!sawDolum && !low, '“Pick a bottle for me” picks in-stock wines rated 4.3+, never ones marked “Needs time”');
  await p.click('.controls [data-act="pick"]');
  await axe(p, 'the pick window');
  const picked = (await p.textContent('#modal .pickcard h3')).trim();
  await p.click('#modal [data-act="pickdrink"]');
  check(new RegExp('Drank one ' + picked.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(await p.textContent('#toast')) || /last/.test(await p.textContent('#toast')), '“Open it” logs one bottle of the pick');
  await p.context().close();
}

async function checkSizeAndPrint(browser) {
  current = 'Text size, layout and print';
  const p = await newPage(browser);
  const small = await p.$$eval('button, a[href], input:not([type=radio]):not([type=file]), select, summary', els => els.filter(e => e.offsetParent !== null && e.getBoundingClientRect().height < 44).map(e => (e.textContent || e.id).trim().slice(0, 30)));
  check(!small.length, 'every button and box is at least 44px tall' + (small.length ? ': ' + small.join(', ') : ''));
  await p.click('.top [data-act="settings"]');
  await axe(p, 'settings');
  await p.click('#modal input[name="size"][value="largest"] + span');
  check(await p.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '26px', '“Largest” text makes the base size 26px');
  await p.click('#modal [data-act="close"]');
  for (const v of ['rating', 'shelf']) {
    await p.click(`[data-view="${v}"]`);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth);
    check(wide <= 390, `at the largest text on a phone, the ${v === 'rating' ? 'best-first' : 'by-shelf'} view does not run off the side (${wide}px)`);
  }
  await p.reload();
  await p.waitForSelector('.card');
  check(await p.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '26px', 'the text size is remembered');
  await p.click('[data-view="rating"]');
  await p.emulateMedia({ media: 'print' });
  await p.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
  const rows = await p.$$eval('#print tbody tr', trs => trs.map(tr => tr.textContent.trim()));
  check(await p.isVisible('#print table') && !(await p.isVisible('#list')), 'printing shows only the table');
  check(rows.filter(Boolean).length === 26 && rows.filter(r => !r).length === 6, 'the printout lists the 26 wines in stock plus 6 empty rows for notes');
  check(/^Morisoli-Borges/.test(rows[0]), 'printed best first, Morisoli-Borges on top');
  await p.emulateMedia({ media: 'screen' });
  await p.context().close();
  const ip = await newPage(browser, { ctx: { viewport: { width: 820, height: 1180 } } });
  check(await ip.evaluate(() => getComputedStyle(document.querySelector('.grid')).gridTemplateColumns.split(' ').length) === 2, 'on an iPad the cards sit two across');
  await ip.context().close();
}

async function checkCloud(browser) {
  current = 'Cloud saving';
  const gh = fakeGitHub();
  const p = await newPage(browser, { gh, hash: '#key=' + KEY });
  check(await until(() => gh.puts.some(m => /Cloud saving turned on/.test(m))), 'the setup link turns cloud saving on (a first save proves the key can write)');
  check(!(await p.evaluate(() => location.hash)), 'the key is removed from the address bar');
  await cardOf(p, 'Butala', 2021).locator('[data-act="drink"]').click();
  await cardOf(p, 'Butala', 2021).locator('[data-act="drink"]').click();
  check(/Saving/.test(await p.textContent('#syncText')), 'status shows Saving…');
  check(await until(() => rw(gh, 'Butala', 2021).bottles === 4), 'two quick taps reach GitHub (Butala 2021: 6 → 4)');
  check(gh.puts.filter(m => /Drank one Butala 2021/.test(m)).length === 1, 'quick taps go up together as one save');
  check(await until(async () => (await p.textContent('#syncText')).trim() === 'Saved'), 'status returns to Saved');
  // Another device changes the list while this one has a change waiting.
  const d = remote(gh);
  d.wines.find(w => w.name === 'Carium').bottles = 3;
  gh.text = JSON.stringify(d);
  gh.sha = 'other-device';
  await cardOf(p, 'Seghesio', 2024).locator('[data-act="more"]').click();
  check(await until(() => rw(gh, 'Seghesio', 2024).bottles === 2), 'a change saved after another device saved still goes through');
  check(rw(gh, 'Carium', 2020).bottles === 3 && rw(gh, 'Butala', 2021).bottles === 4, 'and keeps the other device’s change (no overwrite)');
  check(await until(async () => await bottlesOf(p, 'Carium', 2020) === 3), 'this device then shows the other device’s change too');
  // No internet in the cellar
  gh.offline = true;
  await p.context().setOffline(true);
  await cardOf(p, 'Amon-Ra', 2016).locator('[data-act="drink"]').click();
  check(await until(async () => /later/.test(await p.textContent('#syncText'))), 'with no internet the change is kept and the status says it goes online later');
  await p.reload().catch(() => {});
  await p.context().setOffline(false);
  gh.offline = false;
  await p.reload();
  await p.waitForSelector('.card');
  check(await bottlesOf(p, 'Amon-Ra', 2016) === 1, 'the waiting change survives closing the page');
  check(await until(() => rw(gh, 'Amon-Ra', 2016).bottles === 1, 10000), 'and goes online when the internet is back');
  const txt = gh.text;
  check(txt.split('\n').filter(l => /^    \{"id"/.test(l)).length === remote(gh).wines.length, 'GitHub keeps one wine per line, so its history is easy to read');
  // The list on a second device
  const p2 = await newPage(browser, { gh });
  check(await bottlesOf(p2, 'Amon-Ra', 2016) === 1 && await bottlesOf(p2, 'Butala', 2021) === 4, 'another device (no key needed to look) shows the same list');
  check([...p.hosts, ...p2.hosts].every(h => h === new URL(BASE).host || h === 'api.github.com'), 'the page talks only to its own site and api.github.com');
  check(!p.errors.length && !p2.errors.length, 'no page errors' + ([...p.errors, ...p2.errors].length ? ': ' + [...p.errors, ...p2.errors].join(' | ') : ''));
  await p.context().close();
  await p2.context().close();
}

async function checkKeys(browser) {
  current = 'Keys and backups';
  const gh = fakeGitHub({ readOnly: true });
  const p = await newPage(browser, { gh });
  await p.click('.top [data-act="settings"]');
  await p.fill('#f-key', 'hello');
  await p.click('#modal [data-act="keyon"]');
  check(/does not look like a GitHub key/.test(await p.textContent('#modal')), 'a mistyped key is caught');
  await p.fill('#f-key', KEY);
  await p.click('#modal [data-act="keyon"]');
  check(await until(async () => /cannot save/.test(await p.textContent('#modal'))), 'a key without write access explains how to fix it');
  check(!(await p.evaluate(() => localStorage.getItem('tw.key'))), 'and is not kept');
  gh.readOnly = false;
  await p.fill('#f-key', KEY);
  await p.click('#modal [data-act="keyon"]');
  check(await until(async () => /Cloud saving is on/.test(await p.textContent('#modal'))), 'a good key turns cloud saving on');
  check(await p.isVisible('#modal [data-act="copylink"]'), 'Settings then offers a setup link for Tom’s other devices');
  // The key expires
  gh.token = 'expired';
  await p.click('#modal [data-act="close"]');
  await cardOf(p, 'ZD', 2008).locator('[data-act="more"]').click();
  await until(() => p.evaluate(() => window.TW_TEST.sync.keyBad));
  check((await p.textContent('#syncText')).trim() === 'Saved' && await bottlesOf(p, 'ZD', 2008) === 2, 'if the key stops working, Tom’s change is still saved on his device');
  await p.click('.top [data-act="settings"]');
  check(/stopped working/.test(await p.textContent('#modal')), 'and Settings tells Brandon to paste a new key');
  // Backup and restore
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#modal [data-act="backup"]')]);
  const file = await dl.path();
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  check(saved.wines.length === 28 && saved.wines.find(w => w.name === 'ZD').bottles === 2, 'a backup file holds the whole list');
  await cardOf(p, 'Hero').locator('[data-act="drink"]').click().catch(async () => { await p.click('#modal [data-act="close"]'); await cardOf(p, 'Hero').locator('[data-act="drink"]').click(); });
  await p.click('.top [data-act="settings"]');
  await p.setInputFiles('#f-restore', file);
  await p.click('#modal [data-act="yes"]');
  check(await bottlesOf(p, 'Hero') === 2, 'loading the backup puts the list back');
  await p.click('.top [data-act="settings"]');
  await p.setInputFiles('#f-restore', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
  check(await until(async () => /not a wine list backup/.test(await p.textContent('#modal'))), 'a wrong file is refused');
  // Text typed into the list cannot run as code
  await p.click('#modal [data-act="close"]');
  await p.click('.controls [data-act="add"]');
  await p.fill('#f-name', '<img src=x onerror=alert(1)>');
  await p.click('#modal [data-act="save"]');
  check(await p.locator('#list img').count() === 0 && /<img/.test(await p.textContent('#list')), 'a name with code in it shows as plain text');
  check(!p.errors.length, 'no page errors' + (p.errors.length ? ': ' + p.errors.join(' | ') : ''));
  await p.context().close();
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, fn] of [['Data', checkData], ['Load', checkLoad], ['Drink', checkDrink], ['Form', checkForm], ['Find', checkFind],
    ['Size and print', checkSizeAndPrint], ['Cloud', checkCloud], ['Keys', checkKeys]]) {
    console.log(`\n${name}`);
    try { await fn(browser); } catch (e) { fail('crashed: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' ')); }
  }
  await browser.close();
  console.log(failures.length ? `\n${failures.length} CHECK(S) FAILED\n` + failures.join('\n') : '\nALL CHECKS PASSED');
  process.exit(failures.length ? 1 : 0);
})();
