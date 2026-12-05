'use strict';
{
/* =====================================================================
   Tom's Wine Cellar
   How saving works (see README.md for the long version):
   - The list lives in wines.json in the GitHub repo REPO below.
   - Every change Tom makes is stored first on his device as an "operation"
     (drank one, added a wine, changed a wine...). Nothing is lost if the
     Wi-Fi drops in the cellar.
   - With cloud saving on (a GitHub key, set up once by Brandon), the
     operations are sent to GitHub. They are replayed on top of the newest
     list, so two devices can make changes without overwriting each other.
   - Without a key the site still works; changes stay on that device.
   ===================================================================== */
const REPO = { owner: 'bGOATnote', repo: 'toms-wine', branch: 'main', path: 'wines.json' };
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;
const TITLE = 'Tom’s Wine Cellar';
const SIZES = [
  { id: 'large', label: 'Large', px: 20 },
  { id: 'larger', label: 'Larger', px: 23 },
  { id: 'largest', label: 'Largest', px: 26 }
];
const GRAPES = ['Cabernet', 'Zinfandel', 'Merlot', 'Pinot Noir', 'Shiraz', 'Syrah', 'Malbec', 'Tempranillo', 'Petite Sirah', 'Red blend',
  'Sauvignon Blanc', 'Chardonnay', 'Pinot Grigio', 'Riesling', 'White', 'Rosé', 'Sparkling'];
const TIERS = [
  { id: 'dbl', name: 'Double Black Diamond', range: '4.7 and up' },
  { id: 'blk', name: 'Black Diamond', range: '4.5 to 4.6' },
  { id: 'blu', name: 'Blue Square', range: '4.2 to 4.4' },
  { id: 'grn', name: 'Green Circle', range: 'under 4.2' },
  { id: 'none', name: 'Not rated yet', range: '' }
];
const K = { base: 'tw.base', pending: 'tw.pending', key: 'tw.key', size: 'tw.size', view: 'tw.view', type: 'tw.type', fin: 'tw.fin' };
const TEST = navigator.webdriver === true;
const KEY_URL = 'https://github.com/settings/personal-access-tokens/new?name=' + encodeURIComponent('Tom’s Wine Cellar') +
  '&description=' + encodeURIComponent('Lets the wine site save changes to ' + REPO.repo) +
  '&target_name=' + REPO.owner + '&expires_in=366&contents=write';

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const words = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
};
const newId = () => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function deviceWord() {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'phone';
  return 'computer';
}
const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

/* ---------- the data ---------- */
function cleanWine(w) {
  if (!w || typeof w !== 'object') return null;
  const name = String(w.name == null ? '' : w.name).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return null;
  const id = String(w.id == null ? '' : w.id).replace(/[^\w-]/g, '').slice(0, 40) || newId();
  const grape = String(w.grape == null ? '' : w.grape).replace(/\s+/g, ' ').trim().slice(0, 40);
  let vintage = parseInt(w.vintage, 10);
  if (!(vintage >= 1900 && vintage <= 2100)) vintage = null;
  let rating = w.rating == null || w.rating === '' ? NaN : parseFloat(String(w.rating).replace(',', '.'));
  rating = rating >= 0 && rating <= 5 ? Math.round(rating * 10) / 10 : null;
  let bottles = parseInt(w.bottles, 10);
  bottles = bottles >= 0 ? Math.min(bottles, 999) : 0;
  const m = String(w.shelf == null ? '' : w.shelf).toUpperCase().replace(/\s+/g, '').match(/^(\d{1,2})([LR])$/);
  const shelf = m && +m[1] >= 1 ? (+m[1]) + m[2] : '';
  const note = String(w.note == null ? '' : w.note).replace(/\s+/g, ' ').trim().slice(0, 140);
  return { id, name, grape, vintage, rating, bottles, shelf, note };
}
function cleanDoc(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.wines)) return null;
  const seen = new Set();
  const wines = [];
  for (const x of d.wines) {
    const w = cleanWine(x);
    if (!w) continue;
    while (seen.has(w.id)) w.id = newId();
    seen.add(w.id);
    wines.push(w);
  }
  let shelves = parseInt(d.shelves, 10);
  if (!(shelves >= 1 && shelves <= 20)) shelves = 6;
  const updated = typeof d.updated === 'string' ? d.updated.slice(0, 40) : '';
  return { title: TITLE, shelves, updated, wines };
}
// Operations: adj (bottles +/-), put (add or restore a whole wine), set (change some fields),
// del (remove), all (replace the whole list, used by "load a backup"). Unknown types do nothing.
function applyOps(doc, ops) {
  const d = { ...doc, wines: doc.wines.map(w => ({ ...w })) };
  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    if (op.t === 'adj') {
      const w = d.wines.find(x => x.id === op.id);
      if (w) w.bottles = Math.max(0, Math.min(999, w.bottles + (op.d | 0)));
    } else if (op.t === 'put') {
      const w = cleanWine(op.w);
      if (!w) continue;
      const i = d.wines.findIndex(x => x.id === w.id);
      if (i >= 0) d.wines[i] = w; else d.wines.push(w);
    } else if (op.t === 'set') {
      const i = d.wines.findIndex(x => x.id === op.id);
      if (i >= 0) { const w = cleanWine({ ...d.wines[i], ...op.f, id: op.id }); if (w) d.wines[i] = w; }
    } else if (op.t === 'del') {
      d.wines = d.wines.filter(x => x.id !== op.id);
    } else if (op.t === 'all') {
      const c = cleanDoc({ wines: op.wines, shelves: d.shelves });
      if (c) d.wines = c.wines;
    }
  }
  return d;
}
// One wine per line, so GitHub's history shows clearly what changed.
function docText(d) {
  return '{\n  "title": ' + JSON.stringify(TITLE) + ',\n  "shelves": ' + d.shelves + ',\n  "updated": ' + JSON.stringify(d.updated || '') +
    ',\n  "wines": [\n' + d.wines.map(w => '    ' + JSON.stringify(w)).join(',\n') + '\n  ]\n}\n';
}
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0)));
const b64enc = s => { const b = new TextEncoder().encode(s); let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]); return btoa(bin); };

/* ---------- state ---------- */
const EMPTY = { title: TITLE, shelves: 6, updated: '', wines: [] };
let base = null;            // { doc, sha }: newest list known from GitHub (or the bundled copy)
let pending = [];           // changes not yet on GitHub, oldest first
let doc = EMPTY;            // what Tom sees: base + pending
const ui = { view: 'rating', q: '', type: 'all', finOpen: false };
const sync = { flushing: false, keyBad: false, offline: !navigator.onLine, storageFail: false, lastSaved: 0, remoteBad: false };
let flushTimer = 0, backoff = 0, lastPull = 0, pulling = null, saveSeq = 0, printView = null, toastUndo = null, toastTimer = 0;

const hasKey = () => !!store.get(K.key, '');
function recompute() { doc = applyOps(base ? base.doc : EMPTY, pending); }
function savePending() { sync.storageFail = !store.set(K.pending, pending); }
function commit(op, undoOp, label) {
  op.msg = label;
  pending.push(op);
  savePending();
  recompute();
  render();
  scheduleFlush();
  return undoOp ? { op: undoOp, label } : null;
}

/* ---------- talking to GitHub ---------- */
async function gh(method, body, noKey) {
  const key = noKey ? '' : store.get(K.key, '');
  const headers = { Accept: 'application/vnd.github+json' };
  if (key) headers.Authorization = 'Bearer ' + key;
  if (body) headers['Content-Type'] = 'application/json';
  const url = `${API}/contents/${REPO.path}` + (method === 'GET' ? `?ref=${REPO.branch}` : '');
  return fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
}
function pull(force, inFlush) {
  if (pulling) return pulling;
  if (!force && Date.now() - lastPull < 20000) return Promise.resolve(false);
  lastPull = Date.now();
  const seq = saveSeq;
  pulling = (async () => {
    try {
      let r = await gh('GET');
      if ((r.status === 401 || r.status === 403) && hasKey() && r.headers.get('x-ratelimit-remaining') !== '0') {
        sync.keyBad = true;
        r = await gh('GET', null, true);
      }
      if (!r.ok) return false;
      const j = await r.json();
      sync.offline = false;
      let d = null;
      try { d = cleanDoc(JSON.parse(b64dec(j.content))); } catch (e) { d = null; }
      if (!d) { sync.remoteBad = true; return false; }
      sync.remoteBad = false;
      // A save finished while this was loading, or GitHub briefly returned the copy from
      // before our own save: keep what we just saved.
      if (!inFlush && (seq !== saveSeq || sync.flushing)) return true;
      if (!inFlush && base && base.mine && Date.now() - base.mine < 120000 && d.updated && base.doc.updated && d.updated < base.doc.updated) return true;
      const changed = !base || base.sha !== j.sha || JSON.stringify(base.doc) !== JSON.stringify(d);
      base = { doc: d, sha: j.sha };
      store.set(K.base, base);
      if (changed) { recompute(); render(); }
      return true;
    } catch (e) {
      sync.offline = true;
      return false;
    } finally {
      pulling = null;
      renderSync();
    }
  })();
  return pulling;
}
function scheduleFlush(ms) {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, ms == null ? 2500 : ms); // short wait so quick taps go up together
  renderSync();
}
function commitMsg(batch) {
  const parts = batch.map(o => o.msg).filter(Boolean);
  let m = parts.slice(0, 6).join('; ');
  if (parts.length > 6) m += `; and ${parts.length - 6} more`;
  return ('Tom’s cellar: ' + (m || 'update')).slice(0, 300);
}
async function flush() {
  clearTimeout(flushTimer);
  flushTimer = 0;
  if (sync.flushing || !pending.length || !hasKey() || sync.keyBad) { renderSync(); return; }
  sync.flushing = true;
  renderSync();
  let retry = false;
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!base || !base.sha) {
        if (!(await pull(true, true)) || !base || !base.sha) { retry = !sync.keyBad; break; }
      }
      const batch = pending.slice();
      const next = applyOps(base.doc, batch);
      next.updated = new Date().toISOString();
      const r = await gh('PUT', { message: commitMsg(batch), content: b64enc(docText(next)), sha: base.sha, branch: REPO.branch });
      if (r.ok) {
        const j = await r.json();
        base = { doc: next, sha: j.content && j.content.sha, mine: Date.now() };
        saveSeq++;
        store.set(K.base, base);
        pending = pending.slice(batch.length);
        savePending();
        sync.offline = false;
        sync.lastSaved = Date.now();
        backoff = 0;
        recompute();
        render();
        if (pending.length) continue; // more changes arrived while saving
        break;
      }
      if (r.status === 409 || r.status === 422) { if (pulling) await pulling; await pull(true, true); continue; } // changed elsewhere: replay on the newest
      if (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0') { retry = true; break; }
      if (r.status === 401 || r.status === 403 || r.status === 404) { sync.keyBad = true; break; }
      retry = true;
      break;
    }
  } catch (e) {
    sync.offline = true;
    retry = true;
  } finally {
    sync.flushing = false;
    if (retry && pending.length) {
      backoff = Math.min(backoff ? backoff * 2 : 5000, 300000);
      flushTimer = setTimeout(flush, backoff);
    }
    renderSync();
  }
}
async function connectKey(raw) {
  const k = String(raw || '').trim();
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(k)) return { ok: false, msg: 'That does not look like a GitHub key. It starts with github_pat_' };
  store.set(K.key, k);
  sync.keyBad = false;
  lastPull = 0;
  const got = await pull(true);
  if (sync.keyBad) { store.del(K.key); sync.keyBad = false; return { ok: false, msg: 'GitHub did not accept that key. Make a new one and paste it again.' }; }
  if (!got) return { ok: false, msg: 'Could not reach GitHub. The key is kept and will be tried again when the internet is back.' };
  pending.push({ t: 'hello', msg: `Cloud saving turned on (${deviceWord()})` });
  savePending();
  await flush();
  if (sync.keyBad) {
    store.del(K.key);
    sync.keyBad = false;
    pending = pending.filter(o => o.t !== 'hello');
    savePending();
    return { ok: false, msg: `That key can read the list but cannot save it. When making the key, choose “Only select repositories”, pick ${REPO.repo}, and set Contents to “Read and write”.` };
  }
  return { ok: true, msg: 'Cloud saving is on.' };
}
function keyFromLink() {
  const m = location.hash.match(/^#key=([A-Za-z0-9_]{20,})$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  connectKey(m[1]).then(r => toast(r.ok ? `Cloud saving is on for this ${deviceWord()}.` : r.msg));
}

/* ---------- words and pictures ---------- */
const WHITE = /sauvignon blanc|chardonnay|pinot gri|riesling|viognier|moscato|muscat|chenin|semillon|albarino|vermentino|gewurz|gruner|white|blanc\b/;
function colorOf(w) {
  const g = norm(w.grape);
  if (/sparkl|champagne|prosecco|cava|cremant/.test(g)) return 'sparkling';
  if (/rose/.test(g)) return 'rose';
  if (WHITE.test(g)) return 'white';
  return 'red';
}
const COLOR_WORD = { red: 'Red', white: 'White', rose: 'Rosé', sparkling: 'Sparkling' };
const label = w => w.name + (w.vintage ? ' ' + w.vintage : '');
const grapeText = w => (w.grape && norm(w.grape) !== norm(w.name)) ? w.grape : COLOR_WORD[colorOf(w)] + ' wine';
const sideWord = s => (s === 'L' ? 'Left' : 'Right');
// Vivino has no public API and its terms forbid automated access, so the site only links to it.
const GENERIC_GRAPE = /^(red|white|red blend|white blend|rose|rosé|sparkling|other)$/i;
function vivinoUrl(name, grape, vintage) {
  const q = [name, grape && !GENERIC_GRAPE.test(grape) && norm(grape) !== norm(name) ? grape : '', vintage || ''].filter(Boolean).join(' ');
  return 'https://www.vivino.com/search/wines?q=' + encodeURIComponent(q);
}
function shelfText(shelf) {
  const m = /^(\d+)([LR])$/.exec(shelf || '');
  return m ? `Shelf ${m[1]} · ${sideWord(m[2])}` : 'No shelf yet';
}
function tierOf(r) {
  if (r == null) return 'none';
  const t = Math.round(r * 10);
  return t >= 47 ? 'dbl' : t >= 45 ? 'blk' : t >= 42 ? 'blu' : 'grn';
}
function trail(id, size) {
  const s = size || 26;
  const a = `aria-hidden="true" focusable="false" class="trail"`;
  if (id === 'dbl') return `<svg ${a} width="${Math.round(s * 1.85)}" height="${s}" viewBox="0 0 44 24"><path d="M11 1.5 20.5 12 11 22.5 1.5 12Z M33 1.5 42.5 12 33 22.5 23.5 12Z" fill="#111"/></svg>`;
  if (id === 'blk') return `<svg ${a} width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="#111"/></svg>`;
  if (id === 'blu') return `<svg ${a} width="${s}" height="${s}" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="1.5" fill="#1d4ed8"/></svg>`;
  if (id === 'grn') return `<svg ${a} width="${s}" height="${s}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#15803d"/></svg>`;
  return `<svg ${a} width="${s}" height="${s}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#5b6880" stroke-width="2.5" stroke-dasharray="4 3"/></svg>`;
}
// A small picture of the rack (Left and Right columns, shelf 1 at the top) with this wine's spot filled in.
function rack(shelf, scale, wholeSide) {
  const m = /^(\d+)([LR])$/.exec(shelf || '');
  if (!m) return '';
  const rows = Math.max(doc.shelves, +m[1]);
  const k = scale || 1, cw = 13 * k, ch = 7 * k, g = 2.5 * k;
  const W = 2 * cw + 3 * g, H = rows * ch + (rows + 1) * g;
  let cells = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) {
      const on = (wholeSide || r + 1 === +m[1]) && ((c === 0) === (m[2] === 'L'));
      cells += `<rect x="${(g + c * (cw + g)).toFixed(1)}" y="${(g + r * (ch + g)).toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" rx="${(1.5 * k).toFixed(1)}" fill="${on ? '#8a1538' : '#dbe3ee'}"/>`;
    }
  }
  return `<svg class="rack" aria-hidden="true" focusable="false" width="${W.toFixed(0)}" height="${H.toFixed(0)}" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}"><rect x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}" rx="${(3 * k).toFixed(1)}" fill="#0b1f3a"/>${cells}</svg>`;
}
const chev = '<svg class="chev" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ---------- finding wines ---------- */
// "2R", "shelf 2", "shelf 2 left", "2 right" all mean a shelf. Anything else matches the start of words.
function parseQuery(q) {
  const s = norm(q).trim();
  const m = s.match(/^(?:shelf\s*)?(\d{1,2})\s*(l|r|left|right)?$/);
  if (m && (/shelf/.test(s) || m[2] || m[1].length <= 2)) return { shelf: +m[1], side: m[2] ? m[2][0].toUpperCase() : '' };
  return { tokens: words(s) };
}
function matches(w, pq) {
  if (ui.type !== 'all' && colorOf(w) !== ui.type) return false;
  if (!pq) return true;
  if (pq.shelf) {
    const m = /^(\d+)([LR])$/.exec(w.shelf || '');
    return !!m && +m[1] === pq.shelf && (!pq.side || m[2] === pq.side);
  }
  if (!pq.tokens.length) return true;
  const hay = words([w.name, w.grape, w.vintage || '', w.note, COLOR_WORD[colorOf(w)], w.rating == null ? '' : 'rated'].join(' '));
  return pq.tokens.every(t => hay.some(h => h.startsWith(t)));
}
const byRating = (a, b) => (b.rating == null ? -1 : b.rating) - (a.rating == null ? -1 : a.rating) || a.name.localeCompare(b.name) || (a.vintage || 0) - (b.vintage || 0);
const sameWine = (a, b) => norm(a.name) === norm(b.name) && (a.vintage || 0) === (b.vintage || 0) && norm(a.grape) === norm(b.grape);

/* ---------- drawing the page ---------- */
function card(w, opts) {
  const o = opts || {};
  const tier = tierOf(w.rating);
  const id = esc(w.id);
  const others = doc.wines.filter(x => x.id !== w.id && x.bottles > 0 && sameWine(x, w));
  const rating = w.rating == null
    ? '<span class="rt">Not rated</span>'
    : `<span class="rt">${trail(tier, 18)}<span class="sr">Vivino rating </span>${w.rating.toFixed(1)}<span class="sr"> out of 5</span></span>`;
  return `<article class="card${w.bottles === 1 ? ' low' : ''}" aria-labelledby="n-${id}">
  <div class="card-top">
    <div>
      <h3 class="name" id="n-${id}">${esc(w.name)}${w.vintage ? ` <span class="yr">${w.vintage}</span>` : ''}</h3>
      <p class="grape"><span class="wdot ${colorOf(w)}" aria-hidden="true"></span>${esc(grapeText(w))}<span class="sep" aria-hidden="true">·</span>${rating}</p>
    </div>
    <p class="countbox"><b>${w.bottles}</b><span>${w.bottles === 1 ? 'bottle' : 'bottles'}</span>${w.bottles === 1 ? '<span class="lastone">Last one</span>' : ''}</p>
  </div>
  ${w.note ? `<p class="note">${esc(w.note)}</p>` : ''}
  <p class="where${w.shelf ? '' : ' noshelf'}">${rack(w.shelf)}<span>${shelfText(w.shelf)}</span></p>
  ${others.length ? `<p class="also">Also on ${others.map(x => `${shelfText(x.shelf)} (${plural(x.bottles, 'bottle', 'bottles')})`).join(' and ')}</p>` : ''}
  <div class="btns">
    <button class="btn btn-wine" type="button" data-act="drink" data-id="${id}"><span aria-hidden="true">−</span> Drank one<span class="sr"> of ${esc(label(w))}</span></button>
    <button class="btn btn-line" type="button" data-act="more" data-id="${id}"><span aria-hidden="true">+</span> Add one<span class="sr"> of ${esc(label(w))}</span></button>
  </div>
  <div class="btns2">
    <button class="btn btn-quiet" type="button" data-act="edit" data-id="${id}">Edit<span class="sr"> ${esc(label(w))}</span></button>
    <a class="btn btn-quiet" href="${esc(vivinoUrl(w.name, w.grape, w.vintage))}" target="_blank" rel="noopener noreferrer">Vivino <span aria-hidden="true">↗</span><span class="sr"> page for ${esc(label(w))} (opens Vivino)</span></a>
  </div>
</article>`;
}
function bottlesIn(list) { return list.reduce((n, w) => n + w.bottles, 0); }
function renderStats() {
  const stock = doc.wines.filter(w => w.bottles > 0);
  const kinds = [];
  for (const w of stock) if (!kinds.some(k => sameWine(k, w))) kinds.push(w);
  $('#stats').textContent = `${plural(bottlesIn(stock), 'bottle', 'bottles')} · ${plural(kinds.length, 'different wine', 'different wines')}`;
  const u = base && base.doc && base.doc.updated ? new Date(base.doc.updated) : null;
  $('#updated').textContent = u && !isNaN(u) ? 'List last saved online ' + u.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) + '.' : '';
}
function renderChips() {
  const stock = doc.wines.filter(w => w.bottles > 0);
  const kinds = ['red', 'white', 'rose', 'sparkling'].filter(c => stock.some(w => colorOf(w) === c));
  if (ui.type !== 'all' && !kinds.includes(ui.type)) ui.type = 'all';
  const names = { red: 'Reds', white: 'Whites', rose: 'Rosés', sparkling: 'Sparkling' };
  const chip = (id, text, n, dot) => `<button type="button" class="chip" data-type="${id}" aria-pressed="${ui.type === id}">${dot ? `<span class="wdot ${id}" aria-hidden="true"></span>` : ''}${text} <span aria-hidden="true">(${n})</span><span class="sr">, ${plural(n, 'bottle', 'bottles')}</span></button>`;
  $('#chips').innerHTML = kinds.length < 2 ? '' : chip('all', 'All', bottlesIn(stock), false) +
    kinds.map(c => chip(c, names[c], bottlesIn(stock.filter(w => colorOf(w) === c)), true)).join('');
}
function renderList() {
  const pq = ui.q ? parseQuery(ui.q) : null;
  const filtering = !!pq || ui.type !== 'all';
  const items = doc.wines.filter(w => w.bottles > 0 && matches(w, pq));
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === ui.view)));
  $('[data-act="clear"]').hidden = !ui.q;
  $('#found').textContent = filtering ? (items.length ? `Found ${plural(items.length, 'wine', 'wines')}, ${plural(bottlesIn(items), 'bottle', 'bottles')}.` : '') : '';
  let html = '';
  if (!items.length) {
    html = filtering
      ? `<div class="nothing"><p>No bottles match${ui.q ? ` “${esc(ui.q)}”` : ''}.</p><button class="btn btn-navy" type="button" data-act="showall">Show all wines</button></div>`
      : `<div class="nothing"><p>The cellar is empty.</p><button class="btn btn-wine" type="button" data-act="add">Add a wine</button></div>`;
  } else if (ui.view === 'rating') {
    for (const t of TIERS) {
      const ws = items.filter(w => tierOf(w.rating) === t.id).sort(byRating);
      if (!ws.length) continue;
      html += `<section class="group" aria-labelledby="g-${t.id}"><h2 class="group-h" id="g-${t.id}">${trail(t.id, 30)}<span>${t.name}<small>${t.range ? 'Rated ' + t.range + ' · ' : ''}${plural(bottlesIn(ws), 'bottle', 'bottles')}</small></span></h2><div class="grid">${ws.map(w => card(w)).join('')}</div></section>`;
    }
  } else {
    let sides = '';
    for (const side of ['L', 'R']) {
      const onSide = items.filter(w => w.shelf.endsWith(side));
      if (filtering && !onSide.length) continue;
      const most = Math.max(doc.shelves, ...doc.wines.filter(w => w.shelf.endsWith(side)).map(w => parseInt(w.shelf, 10)));
      let shelves = '';
      for (let n = 1; n <= most; n++) {
        const ws = onSide.filter(w => parseInt(w.shelf, 10) === n).sort(byRating);
        if (filtering && !ws.length) continue;
        const code = n + side;
        shelves += `<section class="shelf" aria-labelledby="s-${code}"><h3 class="shelf-h" id="s-${code}"><span>Shelf ${n} <small>· ${plural(bottlesIn(ws), 'bottle', 'bottles')}</small></span>${ws.length ? `<button class="btn btn-quiet" type="button" data-act="addhere" data-shelf="${code}">+ Add here</button>` : ''}</h3>` +
          (ws.length ? `<div class="grid">${ws.map(w => card(w)).join('')}</div>`
            : `<div class="empty-shelf"><span>Empty shelf</span><button class="btn btn-line" type="button" data-act="addhere" data-shelf="${code}">+ Add a wine here</button></div>`) + '</section>';
      }
      sides += `<div><h2 class="side-h">${rack(`1${side}`, 1.2, true)}${sideWord(side)} side<small>${plural(bottlesIn(onSide), 'bottle', 'bottles')}</small></h2>${shelves}</div>`;
    }
    html = `<div class="sides">${sides}</div>`;
    const loose = items.filter(w => !w.shelf).sort(byRating);
    if (loose.length) html += `<section class="group"><h2 class="group-h"><span>Not on a shelf yet<small>${plural(bottlesIn(loose), 'bottle', 'bottles')}</small></span></h2><div class="grid">${loose.map(w => card(w)).join('')}</div></section>`;
  }
  $('#list').innerHTML = html;
}
function renderFinished() {
  const pq = ui.q ? parseQuery(ui.q) : null;
  const done = doc.wines.filter(w => w.bottles === 0 && matches(w, pq)).sort(byRating);
  if (!done.length) { $('#finished').innerHTML = ''; return; }
  $('#finished').innerHTML = `<details class="finished" id="fin"${ui.finOpen ? ' open' : ''}><summary>${chev}Finished wines <small>(${done.length}) · ${ui.finOpen ? 'tap to hide' : 'tap to see'}</small></summary>
  <p class="hint" style="padding:0 1.1rem .6rem">Wines you drank the last bottle of. Tap “Bought more” when you restock one.</p>
  <ul class="fin-list">${done.map(w => `<li class="fin-item"><div><span class="t">${esc(label(w))}</span><span class="s">${esc(grapeText(w))}${w.rating == null ? '' : ` · rated ${w.rating.toFixed(1)}`} · was on ${shelfText(w.shelf)}</span></div>
  <div class="b"><button class="btn btn-line" type="button" data-act="restock" data-id="${esc(w.id)}">Bought more<span class="sr"> ${esc(label(w))}</span></button><button class="btn btn-quiet" type="button" data-act="edit" data-id="${esc(w.id)}">Edit<span class="sr"> ${esc(label(w))}</span></button></div></li>`).join('')}</ul></details>`;
  $('#fin').addEventListener('toggle', e => {
    ui.finOpen = e.target.open;
    store.set(K.fin, ui.finOpen);
    const s = e.target.querySelector('summary small');
    if (s) s.textContent = `(${done.length}) · ${ui.finOpen ? 'tap to hide' : 'tap to see'}`;
  });
}
function syncState() {
  const dev = deviceWord();
  if (sync.storageFail && !hasKey()) return { cls: 'wait', text: 'Not saved: private browsing?' };
  if (!hasKey() || sync.keyBad) return { cls: '', text: 'Saved', title: `Saved on this ${dev}` };
  if (pending.length && sync.offline) return { cls: 'wait', text: 'Saved · goes online later', title: `Saved on this ${dev}. It goes online when the internet is back.` };
  if (pending.length) return { cls: 'busy', text: 'Saving…' };
  return { cls: '', text: 'Saved', title: 'Saved online' };
}
function renderSync() {
  const s = syncState();
  const el = $('#sync');
  el.className = 'sync' + (s.cls ? ' ' + s.cls : '');
  $('#syncText').textContent = s.text;
  el.title = s.title || s.text;
}
function render() {
  const a = document.activeElement;
  const again = a && a.dataset && a.dataset.act && (a.dataset.id || a.dataset.shelf) && !a.closest('#modal')
    ? `#list [data-act="${a.dataset.act}"]` + (a.dataset.id ? `[data-id="${CSS.escape(a.dataset.id)}"]` : `[data-shelf="${CSS.escape(a.dataset.shelf)}"]`) : null;
  renderStats();
  renderChips();
  renderList();
  renderFinished();
  renderSync();
  if (again) {
    const el = document.querySelector(again);
    if (el) el.focus({ preventScroll: true });
    else if (!document.querySelector('#modal .panel')) $('#list').focus({ preventScroll: true });
  }
}

/* ---------- messages ---------- */
function announce(msg) {
  const l = $('#live');
  l.textContent = '';
  setTimeout(() => { l.textContent = msg; }, 60);
}
function hideToast() { $('#toast').hidden = true; toastUndo = null; }
function toast(msg, undo) {
  const t = $('#toast');
  toastUndo = undo || null;
  t.innerHTML = `<p id="toastMsg">${esc(msg)}</p>${undo ? '<button class="btn" type="button" data-act="undo">Undo</button>' : ''}<button class="x" type="button" data-act="toastok">OK</button>`;
  t.hidden = false;
  announce(msg + (undo ? ' You can undo this.' : ''));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 12000 : 6000);
}
function undo() {
  if (!toastUndo) return;
  const u = toastUndo;
  toastUndo = null;
  commit(u.op, null, 'Undo: ' + u.label);
  toast('Undone.');
}

/* ---------- modals ---------- */
let modalPrev = null;
function openModal(title, body, foot, opts) {
  const o = opts || {};
  if (!$('#modal').innerHTML) modalPrev = document.activeElement;
  hideToast(); // never cover the window's buttons
  $('#modal').innerHTML = `<div class="backdrop"><div class="panel" role="dialog" aria-modal="true" aria-labelledby="mh" tabindex="-1">
    <div class="panel-h"><h2 id="mh">${title}</h2><button class="btn btn-quiet" type="button" data-act="close">Close</button></div>
    <div class="panel-b">${body}</div>${foot ? `<div class="panel-f">${foot}</div>` : ''}</div></div>`;
  $('#app').inert = true;
  $('#app').setAttribute('aria-hidden', 'true');
  document.documentElement.style.overflow = 'hidden';
  const f = o.focus ? $('#modal ' + o.focus) : null;
  (f || $('#modal .panel')).focus({ preventScroll: true });
}
function closeModal() {
  if (!$('#modal').innerHTML) return;
  $('#modal').innerHTML = '';
  $('#app').inert = false;
  $('#app').removeAttribute('aria-hidden');
  document.documentElement.style.overflow = '';
  if (modalPrev && document.contains(modalPrev)) modalPrev.focus({ preventScroll: true });
  modalPrev = null;
}
function confirmBox(title, text, yes, onYes) {
  openModal(esc(title), `<p style="margin:0;font-size:1.15rem">${text}</p>`,
    `<button class="btn btn-wine" type="button" data-act="yes">${esc(yes)}</button><button class="btn btn-quiet" type="button" data-act="close">Cancel</button>`);
  $('#modal [data-act="yes"]').addEventListener('click', () => { closeModal(); onYes(); });
}

/* ---------- actions ---------- */
const find = id => doc.wines.find(w => w.id === id);
function drink(id) {
  const w = find(id);
  if (!w || w.bottles < 1) return;
  const u = commit({ t: 'adj', id, d: -1 }, { t: 'adj', id, d: 1 }, `Drank one ${label(w)}`);
  const left = w.bottles - 1;
  toast(left ? `Drank one ${label(w)}. ${plural(left, 'bottle', 'bottles')} left.` : `That was the last ${label(w)}. It is now under “Finished wines”.`, u);
}
function addOne(id) {
  const w = find(id);
  if (!w) return;
  const u = commit({ t: 'adj', id, d: 1 }, { t: 'adj', id, d: -1 }, `Added one ${label(w)}`);
  toast(`Added a bottle of ${label(w)}. Now ${plural(w.bottles + 1, 'bottle', 'bottles')}.`, u);
}
function removeWine(id) {
  const w = find(id);
  if (!w) return;
  confirmBox('Remove this wine?', `Remove <b>${esc(label(w))}</b> (${esc(shelfText(w.shelf))}) from the list?<br><br>To log a bottle you drank, use “Drank one” instead.`, 'Remove it', () => {
    const u = commit({ t: 'del', id }, { t: 'put', w: { ...w } }, `Removed ${label(w)}`);
    toast(`Removed ${label(w)}.`, u);
  });
}
function setView(v) {
  ui.view = v === 'shelf' ? 'shelf' : 'rating';
  store.set(K.view, ui.view);
  render();
}
function setType(t) {
  ui.type = t;
  store.set(K.type, t);
  render();
}
function applySize(id) {
  const s = SIZES.find(x => x.id === id) || SIZES[0];
  document.documentElement.style.fontSize = s.px + 'px';
  store.set(K.size, s.id);
}

/* ---------- add / edit form ---------- */
function shelfChoices(cur, max) {
  const m = /^(\d+)([LR])$/.exec(cur || '');
  const num = m ? +m[1] : 0, side = m ? m[2] : '';
  let nums = `<label><input type="radio" name="sn" value="0"${num ? '' : ' checked'}><span>None</span></label>`;
  for (let n = 1; n <= Math.max(max, num); n++) nums += `<label><input type="radio" name="sn" value="${n}"${n === num ? ' checked' : ''}><span>${n}</span></label>`;
  const sides = ['L', 'R'].map(s => `<label><input type="radio" name="ss" value="${s}"${s === side ? ' checked' : ''}><span>${sideWord(s)}</span></label>`).join('');
  return { nums, sides };
}
function openForm(w, opts) {
  const o = opts || {};
  const isNew = !w;
  const v = w ? { ...w } : { id: '', name: '', grape: '', vintage: null, rating: null, bottles: 1, shelf: o.shelf || '', note: '' };
  if (o.restock) v.bottles = Math.max(1, v.bottles);
  const names = [...new Set(doc.wines.map(x => x.name))].sort((a, b) => a.localeCompare(b));
  const grapes = GRAPES.includes(v.grape) || !v.grape ? GRAPES : [v.grape, ...GRAPES];
  const sc = shelfChoices(v.shelf, doc.shelves);
  const title = isNew ? 'Add a wine' : o.restock ? `Bought more: ${esc(label(v))}` : `Edit: ${esc(label(v))}`;
  const body = `
  <div class="field"><label for="f-name">Wine name</label>
    <input class="inp" id="f-name" list="f-names" autocomplete="off" autocapitalize="words" maxlength="80" value="${esc(v.name)}" aria-describedby="e-name h-name">
    <datalist id="f-names">${names.map(n => `<option value="${esc(n)}"></option>`).join('')}</datalist>
    <p class="hint" id="h-name">${isNew ? 'Start typing. Names already in the cellar will show up.' : ''}</p><p class="err" id="e-name"></p></div>
  <div class="field"><label for="f-grape">Grape</label>
    <select class="inp" id="f-grape"><option value="">Choose the grape</option>${grapes.map(g => `<option${g === v.grape ? ' selected' : ''}>${esc(g)}</option>`).join('')}<option value="__other">Other (type it)</option></select>
    <input class="inp" id="f-grape2" maxlength="40" placeholder="Type the grape" aria-label="Other grape" hidden></div>
  <div class="two">
    <div class="field"><label for="f-year">Year</label>
      <input class="inp" id="f-year" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="For example 2021" value="${v.vintage || ''}" aria-describedby="e-year h-year">
      <p class="hint" id="h-year">Leave empty if there is no year.</p><p class="err" id="e-year"></p></div>
    <div class="field"><span class="lab" id="l-rating">Vivino rating (out of 5)</span>
      <div class="stepper"><button class="btn btn-quiet" type="button" data-act="step" data-for="f-rating" data-d="-0.1" aria-label="Lower rating">−</button>
      <input class="inp" id="f-rating" inputmode="decimal" maxlength="3" autocomplete="off" placeholder="—" value="${v.rating == null ? '' : v.rating.toFixed(1)}" aria-labelledby="l-rating" aria-describedby="e-rating h-rating">
      <button class="btn btn-quiet" type="button" data-act="step" data-for="f-rating" data-d="0.1" aria-label="Raise rating">+</button></div>
      <p class="hint" id="h-rating">Leave empty if not rated.</p><p class="err" id="e-rating"></p>
      <a class="btn btn-quiet" id="f-vivino" href="${esc(vivinoUrl(v.name, v.grape, v.vintage))}" target="_blank" rel="noopener noreferrer">Look up on Vivino <span aria-hidden="true">↗</span></a></div>
  </div>
  <div class="field"><span class="lab" id="l-bottles">How many bottles</span>
    <div class="stepper"><button class="btn btn-quiet" type="button" data-act="step" data-for="f-bottles" data-d="-1" aria-label="One fewer bottle">−</button>
    <input class="inp" id="f-bottles" inputmode="numeric" maxlength="3" autocomplete="off" value="${v.bottles}" aria-labelledby="l-bottles" aria-describedby="e-bottles">
    <button class="btn btn-quiet" type="button" data-act="step" data-for="f-bottles" data-d="1" aria-label="One more bottle">+</button></div><p class="err" id="e-bottles"></p></div>
  <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="lab" style="padding:0;margin-bottom:.4rem;font-weight:800;font-size:1.12rem">Which shelf</legend>
    <div class="pick">${sc.nums}</div></fieldset>
  <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="lab" style="padding:0;margin-bottom:.4rem;font-weight:800;font-size:1.12rem">Which side</legend>
    <div class="pick">${sc.sides}</div><p class="err" id="e-shelf"></p></fieldset>
  <div class="field"><label for="f-note">Note</label>
    <input class="inp" id="f-note" maxlength="140" autocomplete="off" placeholder="For example: Needs time, or Gift from Bob" value="${esc(v.note)}"></div>
  ${isNew ? '' : `<div><button class="btn btn-danger" type="button" data-act="remove" data-id="${esc(v.id)}">Remove from the list</button></div>`}`;
  const foot = `<button class="btn btn-wine" type="button" data-act="save">${isNew ? 'Add to the cellar' : 'Save'}</button><button class="btn btn-quiet" type="button" data-act="close">Cancel</button>`;
  openModal(title, body, foot, { focus: isNew && !o.shelf ? '#f-name' : null });

  const g = $('#f-grape'), g2 = $('#f-grape2');
  g.addEventListener('change', () => { g2.hidden = g.value !== '__other'; if (!g2.hidden) g2.focus(); });
  // Re-buying a wine Tom already knows: fill in its grape and rating.
  let touched = false;
  g.addEventListener('input', () => { touched = true; });
  $('#f-rating').addEventListener('input', () => { touched = true; });
  const fill = () => {
    if (!isNew || touched) return;
    const name = norm($('#f-name').value.trim());
    const prev = doc.wines.filter(x => norm(x.name) === name).sort((a, b) => (b.vintage || 0) - (a.vintage || 0))[0];
    if (!prev) return;
    if (prev.grape) {
      if (![...g.options].some(op => op.value === prev.grape)) g.add(new Option(prev.grape, prev.grape), 1);
      g.value = prev.grape;
    }
    if (prev.rating != null) $('#f-rating').value = prev.rating.toFixed(1);
    $('#h-name').textContent = `Filled in the grape and rating from your other ${prev.name}. Change them if this one is different.`;
  };
  $('#f-name').addEventListener('change', fill);
  $('#f-name').addEventListener('input', () => { if (names.some(n => norm(n) === norm($('#f-name').value.trim()))) fill(); });
  const viv = () => {
    const gv = g.value === '__other' ? g2.value.trim() : g.value;
    $('#f-vivino').href = vivinoUrl($('#f-name').value.trim() || 'wine', gv, /^\d{4}$/.test($('#f-year').value.trim()) ? $('#f-year').value.trim() : '');
  };
  ['#f-name', '#f-year', '#f-grape', '#f-grape2'].forEach(sel => { $(sel).addEventListener('input', viv); $(sel).addEventListener('change', viv); });
  $('#modal [data-act="save"]').addEventListener('click', () => saveForm(v, isNew, o));
}
function step(id, d) {
  const el = $('#' + id);
  if (!el) return;
  if (id === 'f-rating') {
    let r = parseFloat(el.value.replace(',', '.'));
    r = isNaN(r) ? 4.0 : r + d;
    el.value = Math.min(5, Math.max(0, Math.round(r * 10) / 10)).toFixed(1);
  } else {
    const n = parseInt(el.value, 10);
    el.value = String(Math.min(999, Math.max(0, (isNaN(n) ? 0 : n) + d)));
  }
  el.dispatchEvent(new Event('input'));
}
function saveForm(old, isNew, o) {
  const errs = {};
  const val = id => $('#' + id).value.trim();
  const name = val('f-name').replace(/\s+/g, ' ');
  if (!name) errs.name = 'Please type the wine’s name.';
  const gsel = $('#f-grape').value;
  const grape = gsel === '__other' ? val('f-grape2') : gsel;
  const ys = val('f-year');
  let vintage = null;
  if (ys) { vintage = parseInt(ys, 10); if (!/^\d{4}$/.test(ys) || vintage < 1900 || vintage > 2100) errs.year = 'The year should look like 2021, or leave it empty.'; }
  const rs = val('f-rating').replace(',', '.');
  let rating = null;
  if (rs && rs !== '—') { rating = parseFloat(rs); if (!/^\d(\.\d)?$/.test(rs) || rating > 5) errs.rating = 'Use a number from 0 to 5, like 4.5.'; }
  const bs = val('f-bottles');
  const bottles = parseInt(bs, 10);
  if (!/^\d{1,3}$/.test(bs)) errs.bottles = 'Type how many bottles, like 2.';
  const sn = +(document.querySelector('#modal input[name="sn"]:checked') || { value: 0 }).value;
  const ssEl = document.querySelector('#modal input[name="ss"]:checked');
  if (sn && !ssEl) errs.shelf = 'Please choose Left or Right.';
  const shelf = sn && ssEl ? sn + ssEl.value : '';
  const note = val('f-note');
  for (const f of ['name', 'year', 'rating', 'bottles', 'shelf']) {
    const e = $('#e-' + f);
    if (e) e.textContent = errs[f] || '';
    const inp = { name: '#f-name', year: '#f-year', rating: '#f-rating', bottles: '#f-bottles' }[f];
    if (inp) $(inp).setAttribute('aria-invalid', errs[f] ? 'true' : 'false');
  }
  const firstErr = Object.keys(errs)[0];
  if (firstErr) {
    const target = { name: '#f-name', year: '#f-year', rating: '#f-rating', bottles: '#f-bottles', shelf: '#modal input[name="ss"]' }[firstErr];
    $(target).focus();
    announce(errs[firstErr]);
    return;
  }
  const w = cleanWine({ id: isNew ? newId() : old.id, name, grape, vintage, rating, bottles, shelf, note });
  closeModal();
  if (isNew) {
    // Same wine, same year, same shelf already listed: add the bottles to it instead of making a copy.
    const twin = doc.wines.find(x => norm(x.name) === norm(w.name) && (x.vintage || 0) === (w.vintage || 0) && x.shelf === w.shelf);
    if (twin) {
      const f = { bottles: twin.bottles + w.bottles };
      if (w.grape) f.grape = w.grape;
      if (w.rating != null) f.rating = w.rating;
      if (w.note) f.note = w.note;
      const back = {};
      for (const k of Object.keys(f)) back[k] = twin[k];
      const u = commit({ t: 'set', id: twin.id, f }, { t: 'set', id: twin.id, f: back }, `Added ${w.bottles} ${label(w)}`);
      toast(`Added ${plural(w.bottles, 'bottle', 'bottles')} to ${label(twin)} on ${shelfText(twin.shelf)}. Now ${f.bottles}.`, u);
      return;
    }
    const u = commit({ t: 'put', w }, { t: 'del', id: w.id }, `Added ${label(w)}`);
    toast(`Added ${label(w)}: ${plural(w.bottles, 'bottle', 'bottles')}, ${shelfText(w.shelf)}.`, u);
    return;
  }
  const cur = find(old.id) || old;
  const f = {}, back = {};
  for (const k of ['name', 'grape', 'vintage', 'rating', 'bottles', 'shelf', 'note']) {
    if (w[k] !== cur[k]) { f[k] = w[k]; back[k] = cur[k]; }
  }
  if (!Object.keys(f).length) { toast('No changes.'); return; }
  const u = commit({ t: 'set', id: old.id, f }, { t: 'set', id: old.id, f: back }, `${o.restock ? 'Restocked' : 'Changed'} ${label(w)}`);
  toast(o.restock ? `${label(w)} is back: ${plural(w.bottles, 'bottle', 'bottles')}, ${shelfText(w.shelf)}.` : `Saved ${label(w)}.`, u);
}

/* ---------- pick a bottle ---------- */
let lastPick = '';
function openPick() {
  const pool = doc.wines.filter(w => w.bottles > 0 && !/needs? time|wait|hold|too young|not yet/i.test(w.note));
  const good = pool.filter(w => (w.rating || 0) >= 4.3);
  let from = good.length ? good : pool;
  if (from.length > 1) from = from.filter(w => w.id !== lastPick);
  if (!from.length) {
    openModal('Après-ski pick', '<p style="margin:0;font-size:1.15rem">There are no bottles to pick from yet. Add a wine first.</p>', '<button class="btn btn-quiet" type="button" data-act="close">Close</button>');
    return;
  }
  let total = from.reduce((n, w) => n + Math.min(w.bottles, 4), 0);
  let r = Math.random() * total, pick = from[0];
  for (const w of from) { r -= Math.min(w.bottles, 4); if (r <= 0) { pick = w; break; } }
  lastPick = pick.id;
  const body = `<p style="margin:0;font-size:1.1rem">Picked from your best-rated bottles. Wines marked “Needs time” are left out.</p>
  <div class="pickcard"><span class="ticket">${trail(tierOf(pick.rating), 18)} Tonight’s pick</span>
    <h3 class="name">${esc(pick.name)}${pick.vintage ? ` <span class="yr">${pick.vintage}</span>` : ''}</h3>
    <p class="grape"><span class="wdot ${colorOf(pick)}" aria-hidden="true"></span>${esc(grapeText(pick))}${pick.rating == null ? '' : ` · Vivino ${pick.rating.toFixed(1)}`}</p>
    <p class="where">${rack(pick.shelf, 1.6)}<span>${shelfText(pick.shelf)}</span></p>
    <p class="count"><b>${pick.bottles}</b> ${pick.bottles === 1 ? 'bottle' : 'bottles'}</p>
    <p style="margin:0"><a class="btn btn-quiet" href="${esc(vivinoUrl(pick.name, pick.grape, pick.vintage))}" target="_blank" rel="noopener noreferrer">See it on Vivino <span aria-hidden="true">↗</span></a></p></div>`;
  openModal('Après-ski pick', body,
    `<button class="btn btn-wine" type="button" data-act="pickdrink" data-pid="${esc(pick.id)}">Open it (mark one drunk)</button><button class="btn btn-line" type="button" data-act="pick">Pick another</button>`);
}

/* ---------- print ---------- */
function buildPrint(view) {
  const ws = doc.wines.filter(w => w.bottles > 0);
  const order = s => { const m = /^(\d+)([LR])$/.exec(s || ''); return m ? (m[2] === 'L' ? 0 : 100) + +m[1] : 999; };
  if (view === 'shelf') ws.sort((a, b) => order(a.shelf) - order(b.shelf) || byRating(a, b)); else ws.sort(byRating);
  const today = new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  const row = w => `<tr><td>${esc(w.name)}</td><td>${esc(w.grape)}</td><td class="n">${w.vintage || ''}</td><td class="n">${w.rating == null ? '' : w.rating.toFixed(1)}</td><td class="n">${w.bottles}</td><td class="n">${esc(w.shelf)}</td><td>${esc(w.note)}</td></tr>`;
  $('#print').innerHTML = `<h1>${TITLE}</h1><p class="sub">${view === 'shelf' ? 'By shelf' : 'Best first'} · ${plural(bottlesIn(ws), 'bottle', 'bottles')} · printed ${esc(today)} · ${esc(location.host + location.pathname)}</p>
  <table><thead><tr><th>Wine</th><th>Grape</th><th>Year</th><th>Rating</th><th>Bottles</th><th>Shelf</th><th>Note</th></tr></thead>
  <tbody>${ws.map(row).join('')}${'<tr class="blank"><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>'.repeat(6)}</tbody></table>`;
}
function doPrint(view) {
  printView = view || ui.view;
  buildPrint(printView);
  closeModal();
  setTimeout(() => window.print(), 80);
}

/* ---------- settings ---------- */
function openSettings(msg) {
  const size = store.get(K.size, 'large');
  const key = store.get(K.key, '');
  let cloud;
  if (key && !sync.keyBad) {
    cloud = `<p class="okmsg">✓ Cloud saving is on. Changes go online and show on every device that is set up.</p>
      ${pending.length ? `<p>${plural(pending.length, 'change is', 'changes are')} waiting to go online${sync.offline ? ' (no internet right now)' : ''}.</p>` : ''}
      <div class="bigrow"><button class="btn btn-line" type="button" data-act="copylink">Copy setup link for another device</button><button class="btn btn-quiet" type="button" data-act="keyoff">Turn off on this ${deviceWord()}</button></div>
      <p class="hint">Anyone with the setup link can change the list, so only send it to Tom.</p>`;
  } else {
    cloud = `${key && sync.keyBad ? '<p class="warnmsg">The GitHub key stopped working (it may have expired). Changes are still saved on this device. Paste a new key below.</p>'
      : `<p>Off. Changes are saved on this ${deviceWord()} only. Turn it on so changes show on every device and a copy is kept online.</p>`}
      <ol><li><a class="linkout" href="${KEY_URL}" target="_blank" rel="noopener noreferrer">Make a key on GitHub ↗</a> (signed in as ${REPO.owner}).</li>
      <li>Under “Repository access” choose “Only select repositories” and pick <b>${REPO.repo}</b>. Contents is already set to “Read and write”.</li>
      <li>Tap “Generate token”, copy it, and paste it here.</li></ol>
      <div class="field"><label for="f-key">GitHub key</label><input class="inp" id="f-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…"></div>
      <div><button class="btn btn-navy" type="button" data-act="keyon">Turn on cloud saving</button></div>`;
  }
  const body = `${msg ? `<p class="${msg.ok ? 'okmsg' : 'warnmsg'}" role="alert">${esc(msg.text)}</p>` : ''}
  <section class="box" aria-labelledby="st-size"><h3 id="st-size">Text size</h3>
    <div class="pick" role="radiogroup" aria-labelledby="st-size">${SIZES.map(s => `<label><input type="radio" name="size" value="${s.id}"${s.id === size ? ' checked' : ''}><span style="font-size:${(s.px / 20).toFixed(2)}em">${s.label}</span></label>`).join('')}</div>
    <p class="hint">You can also pinch with two fingers to zoom.</p></section>
  <section class="box" aria-labelledby="st-print"><h3 id="st-print">Print the list</h3>
    <p>A clean table like the paper copy, with empty rows at the bottom for notes.</p>
    <div class="bigrow"><button class="btn btn-line" type="button" data-act="printas" data-v="rating">Print best first</button><button class="btn btn-line" type="button" data-act="printas" data-v="shelf">Print by shelf</button></div></section>
  <section class="box" aria-labelledby="st-home"><h3 id="st-home">Put it on the Home Screen</h3>
    ${standalone() ? '<p class="okmsg">✓ You are using the Home Screen app.</p>' : `<ol><li>Open this page in Safari.</li><li>Tap the Share button (the square with an arrow pointing up).</li><li>Tap “Add to Home Screen”, then “Add”.</li><li>From now on, open <b>Tom’s Wine</b> from its icon.</li></ol>
    <p class="hint">On iPhone and iPad, the Home Screen icon also keeps changes from being cleared by Safari.</p>`}</section>
  <section class="box" aria-labelledby="st-backup"><h3 id="st-backup">Backup</h3>
    <p>Save a copy of the whole list as a file, or load one back.</p>
    <div class="bigrow"><button class="btn btn-line" type="button" data-act="backup">Save a backup file</button><button class="btn btn-quiet" type="button" data-act="restore">Load a backup file</button></div>
    <input type="file" id="f-restore" accept="application/json,.json" hidden></section>
  <section class="box" aria-labelledby="st-cloud"><h3 id="st-cloud">Cloud saving (set up by Brandon)</h3>${cloud}
    ${sync.remoteBad ? `<p class="warnmsg">The list on GitHub (${REPO.path}) has a typo and can’t be read. Tom’s changes are kept on this device until it is fixed.</p>` : ''}</section>`;
  openModal('Settings', body, null);
  document.querySelectorAll('#modal input[name="size"]').forEach(r => r.addEventListener('change', () => { applySize(r.value); announce('Text size ' + r.value); }));
  $('#f-restore').addEventListener('change', restoreFile);
}
function backupFile() {
  const blob = new Blob([docText({ ...doc, updated: new Date().toISOString() })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `toms-wine-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  toast('Backup file saved.');
}
function restoreFile(e) {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  if (f.size > 1000000) { openSettings({ ok: false, text: 'That file is too big to be a wine list backup.' }); return; }
  const rd = new FileReader();
  rd.onload = () => {
    let d = null;
    try { d = cleanDoc(JSON.parse(rd.result)); } catch (err) { d = null; }
    if (!d || !d.wines.length) { openSettings({ ok: false, text: 'That file is not a wine list backup.' }); return; }
    const stock = d.wines.filter(w => w.bottles > 0);
    confirmBox('Load this backup?', `The backup has ${plural(stock.length, 'wine', 'wines')} and ${plural(bottlesIn(stock), 'bottle', 'bottles')}. It will replace the list you see now. You can undo right after.`, 'Load the backup', () => {
      const u = commit({ t: 'all', wines: d.wines }, { t: 'all', wines: doc.wines.map(w => ({ ...w })) }, 'Loaded a backup');
      toast('Backup loaded.', u);
    });
  };
  rd.readAsText(f);
}
async function copyLink() {
  const link = `${location.origin}${location.pathname}#key=${store.get(K.key, '')}`;
  try {
    await navigator.clipboard.writeText(link);
    toast('Setup link copied. Text it to Tom’s other device and tap it there.');
  } catch (e) {
    openModal('Setup link', `<p style="margin:0">Copy this link and open it on the other device:</p><textarea class="inp" readonly id="f-link">${esc(link)}</textarea>`, '<button class="btn btn-quiet" type="button" data-act="close">Close</button>', { focus: '#f-link' });
    $('#f-link').select();
  }
}

/* ---------- wiring ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act],[data-view],[data-type]');
  if (!b || b.disabled) return;
  if (b.dataset.view) return setView(b.dataset.view);
  if (b.dataset.type) return setType(b.dataset.type);
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'drink': return drink(id);
    case 'more': return addOne(id);
    case 'edit': { const w = find(id); return w && openForm(w); }
    case 'restock': { const w = find(id); return w && openForm(w, { restock: true }); }
    case 'remove': closeModal(); return removeWine(id);
    case 'add': return openForm(null);
    case 'addhere': return openForm(null, { shelf: b.dataset.shelf });
    case 'step': return step(b.dataset.for, parseFloat(b.dataset.d));
    case 'pick': return openPick();
    case 'pickdrink': closeModal(); return drink(b.dataset.pid);
    case 'settings': return openSettings();
    case 'close': return closeModal();
    case 'print': return doPrint(ui.view);
    case 'printas': return doPrint(b.dataset.v);
    case 'backup': return backupFile();
    case 'restore': return $('#f-restore').click();
    case 'copylink': return copyLink();
    case 'keyoff':
      store.del(K.key);
      sync.keyBad = false;
      renderSync();
      return openSettings({ ok: true, text: `Cloud saving is off on this ${deviceWord()}. Changes stay on this device.` });
    case 'keyon': {
      b.disabled = true;
      b.textContent = 'Checking the key…';
      return connectKey($('#f-key').value).then(r => openSettings({ ok: r.ok, text: r.msg }));
    }
    case 'undo': return undo();
    case 'toastok': return hideToast();
    case 'clear': case 'showall':
      $('#q').value = '';
      ui.q = '';
      ui.type = 'all';
      store.set(K.type, 'all');
      render();
      return $('#q').focus();
    case 'top': window.scrollTo({ top: 0, behavior: 'smooth' }); return $('#q').focus({ preventScroll: true });
  }
});
let qTimer = 0;
$('#q').addEventListener('input', () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => { ui.q = $('#q').value.trim(); render(); }, 150);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#modal').innerHTML) { e.preventDefault(); closeModal(); }
  if (e.key === 'Tab' && $('#modal').innerHTML) { // keep the keyboard inside the open window
    const f = [...document.querySelectorAll('#modal button:not([disabled]), #modal input:not([hidden]):not([type=file]), #modal select, #modal textarea, #modal a[href]')].filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === $('#modal .panel'))) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});
const t = $('#toast');
t.addEventListener('mouseenter', () => clearTimeout(toastTimer));
t.addEventListener('focusin', () => clearTimeout(toastTimer));
t.addEventListener('mouseleave', () => { clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 5000); });
window.addEventListener('scroll', () => { $('.totop').hidden = window.scrollY < 900; }, { passive: true });
window.addEventListener('beforeprint', () => buildPrint(printView || ui.view));
window.addEventListener('afterprint', () => { printView = null; });
window.addEventListener('online', () => { sync.offline = false; lastPull = 0; pull(true).then(() => scheduleFlush(300)); });
window.addEventListener('offline', () => { sync.offline = true; renderSync(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { pull(false).then(() => { if (pending.length) scheduleFlush(300); }); }
  else if (pending.length && hasKey() && !sync.keyBad) flush();
});
window.addEventListener('storage', e => { // another tab changed the list
  if (e.key === K.pending || e.key === K.base) {
    base = store.get(K.base, base);
    pending = store.get(K.pending, pending);
    recompute();
    render();
  }
});

/* ---------- start ---------- */
async function start() {
  applySize(store.get(K.size, 'large'));
  ui.view = store.get(K.view, 'rating') === 'shelf' ? 'shelf' : 'rating';
  ui.type = store.get(K.type, 'all');
  ui.finOpen = store.get(K.fin, false) === true;
  const saved = store.get(K.base, null);
  const sd = saved && cleanDoc(saved.doc);
  if (sd) base = { doc: sd, sha: typeof saved.sha === 'string' ? saved.sha : null };
  const p = store.get(K.pending, []);
  pending = Array.isArray(p) ? p.filter(o => o && typeof o === 'object' && typeof o.t === 'string') : [];
  if (!base) {
    try {
      const r = await fetch('wines.json', { cache: 'no-cache' });
      const d = cleanDoc(await r.json());
      if (d) base = { doc: d, sha: null };
    } catch (e) { /* offline on the very first visit: start empty, GitHub fills it in */ }
  }
  recompute();
  render();
  keyFromLink();
  pull(true).then(() => { if (pending.length) scheduleFlush(500); });
  setInterval(() => { if (document.visibilityState === 'visible') pull(false); }, 5 * 60 * 1000);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && !TEST && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
if (TEST) {
  window.TW_TEST = {
    get doc() { return doc; }, get pending() { return pending; }, get base() { return base; }, get sync() { return sync; },
    flush: () => flush(), pull: () => { lastPull = 0; return pull(true); }, applyOps, cleanDoc, parseQuery, colorOf
  };
}
start();
}
