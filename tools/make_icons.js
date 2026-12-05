// Draws the Home Screen icon (snowy peaks behind a wine glass) and saves the PNG sizes.
// Run from tests/ (it uses that folder's Playwright): node ../tools/make_icons.js
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }));
const path = require('path');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#071528"/><stop offset="1" stop-color="#17345f"/></linearGradient></defs>
  <rect width="512" height="512" fill="url(#sky)"/>
  <g fill="#fff" opacity=".8"><circle cx="90" cy="96" r="5"/><circle cx="410" cy="80" r="6"/><circle cx="350" cy="150" r="4"/><circle cx="150" cy="170" r="4"/><circle cx="440" cy="200" r="4"/></g>
  <path d="M0 512 V330 L110 220 L190 300 L300 170 L420 300 L512 240 V512Z" fill="#2c4a7a"/>
  <path d="M110 220 L145 255 L128 262 L110 248 L92 262 L80 250Z M300 170 L345 222 L322 230 L300 212 L280 232 L258 220Z" fill="#e9f1fb"/>
  <path d="M0 512 V400 L140 350 L260 410 L380 340 L512 390 V512Z" fill="#dfe8f4"/>
  <g transform="translate(256 300)">
    <path d="M-72 -150 H72 L62 -40 A62 62 0 0 1 0 22 A62 62 0 0 1 -62 -40 Z" fill="#fff" fill-opacity=".18" stroke="#fff" stroke-width="12" stroke-linejoin="round"/>
    <path d="M-66 -82 H66 L60 -40 A60 60 0 0 1 0 16 A60 60 0 0 1 -60 -40 Z" fill="#8a1538"/>
    <path d="M0 22 V118 M-56 128 H56" stroke="#fff" stroke-width="14" stroke-linecap="round"/>
  </g>
</svg>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent(`<style>html,body{margin:0}</style>${svg}`);
  const out = path.join(__dirname, '..');
  for (const [file, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
    await p.setViewportSize({ width: size, height: size });
    await p.evaluate(s => { const el = document.querySelector('svg'); el.setAttribute('width', s); el.setAttribute('height', s); el.style.display = 'block'; }, size);
    await p.screenshot({ path: path.join(out, file), clip: { x: 0, y: 0, width: size, height: size } });
  }
  await b.close();
  console.log('icons written');
})();
