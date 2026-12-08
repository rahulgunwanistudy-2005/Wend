// Renders docs/assets/wend-cover.png and docs/assets/rewind-simulation.gif from the demo.
// Run through `bash scripts/video/assets.sh`, which serves a fresh preview build.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const base = `http://localhost:${process.env.PORT}`;
const out = `${process.env.WORK}/assets`;
mkdirSync(`${out}/gif`, { recursive: true });
const browser = await chromium.launch();

// Rewind frames: every simulated day across three valleys.
for (let day = 1; day <= 20; day++) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 840 }, deviceScaleFactor: 1 });
  await page.goto(`${base}/game.html?days=${day}`);
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('rule-close')?.click());
  await page.locator('#map').screenshot({ path: `${out}/gif/${String(day).padStart(2, '0')}.png` });
  await page.close();
}
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '1.6', '-i', `${out}/gif/%02d.png`, '-vf',
  'scale=620:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4',
  '-loop', '0', 'docs/assets/rewind-simulation.gif']);

// Cover: Friday of the third simulated week.
const map = await browser.newPage({ viewport: { width: 1100, height: 840 }, deviceScaleFactor: 2 });
await map.goto(`${base}/game.html?days=18`);
await map.waitForTimeout(1500);
await map.evaluate(() => document.getElementById('rule-close')?.click());
await map.locator('#map').screenshot({ path: `${out}/cover-map.png` });
const cover = await browser.newPage({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 1 });
await cover.goto(`${base}/stage.html`);
await cover.evaluate(() => document.fonts.ready);
await cover.setContent(`<!doctype html><html><head><base href="${base}/"><style>
@font-face { font-family: "Instrument Serif"; src: url("instrument-serif-latin-400-normal.woff2"); }
@font-face { font-family: "IBM Plex Sans"; src: url("ibm-plex-sans-latin-400-normal.woff2"); }
body { margin: 0; width: 1500px; height: 1000px; background: #f3ead4; color: #303823; font-family: "IBM Plex Sans", sans-serif; }
.frame { position: absolute; inset: 48px; border: 1px solid #a49875; padding: 30px 32px; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #a49875; padding-bottom: 14px; }
.brand { font: 64px/1 "Instrument Serif", serif; } .brand span { color: #913d25; font-size: 34px; margin-right: 10px; }
.kicker { font-size: 21px; color: #514e38; }
h1 { position: absolute; left: 32px; top: 180px; width: 520px; font: 80px/1.02 "Instrument Serif", serif; font-weight: 400; margin: 0; }
h1 em { color: #913d25; font-style: normal; }
.ladder { position: absolute; left: 32px; top: 540px; width: 480px; border-top: 1px solid #a49875; padding-top: 18px; font-size: 19px; line-height: 1.55; color: #514e38; }
.ladder b { color: #303823; font-weight: 400; font-family: "Instrument Serif", serif; font-size: 27px; }
img { position: absolute; right: 32px; top: 140px; width: 750px; border: 1px solid #a49875; }
.note { position: absolute; left: 32px; bottom: 26px; font-size: 18px; color: #514e38; }
.caption { position: absolute; right: 32px; bottom: 26px; font-size: 18px; color: #514e38; }
</style></head><body><div class="frame">
<header><div class="brand"><span>◇</span>Wend</div><div class="kicker">A daily delivery puzzle on Reddit</div></header>
<h1>A new valley every Monday. <em>Find the better way.</em></h1>
<div class="ladder"><b>Friday’s round · 5 parcels · 3 powers</b><br>Opening hours today. Take the horse, the rope or the clock, or not. Only a perfect route earns three stars.</div>
<img src="assets/cover-map.png" alt="">
<p class="note">Simulated walkers and history</p>
<p class="caption">Elderdale, day 18: roads worn in since Monday.</p>
</div></body></html>`);
await cover.waitForTimeout(800);
await cover.screenshot({ path: 'docs/assets/wend-cover.png' });
await browser.close();
console.log('wrote docs/assets/wend-cover.png and docs/assets/rewind-simulation.gif');
