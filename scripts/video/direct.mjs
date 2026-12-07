// Plays the Wend demo in time with the narration and records it.
// Output: frames/*.jpg, frames.json (timestamps), cues.json (narration starts).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const ROOT = process.env.WORK;
const STAGE = `http://localhost:${process.env.PORT}/stage.html`;
const lines = readFileSync(`${ROOT}/vo/lines.txt`, 'utf8').trim().split('\n');
const durations = readFileSync(`${ROOT}/vo/durations.txt`, 'utf8').trim().split('\n').map((l) => Number(l.split(' ')[1]));
const route = [129, 156, 183, 211, 238, 265, 293, 292, 319, 347, 374, 401, 428, 455, 483, 510, 537];
const LANE = { x: 236, y: 470 }; // tile (8,14) in game-page CSS px at 1100 wide

rmSync(`${ROOT}/frames`, { recursive: true, force: true });
mkdirSync(`${ROOT}/frames`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(STAGE);
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => { localStorage.clear(); });
await page.evaluate(() => { document.getElementById('game').src = 'game.html?days=20'; });
await page.waitForTimeout(2500);
const game = page.frames().find((f) => f.url().includes('game.html'));
await game.evaluate(() => localStorage.setItem('wend-map-hint', 'seen'));
await game.evaluate(() => location.reload());
await page.waitForTimeout(2500);
const g = () => page.frames().find((f) => f.url().includes('game.html'));
await page.evaluate(() => stage.card('hook', true));
await page.waitForTimeout(700);

// Recording
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const i = frames.length;
  writeFileSync(`${ROOT}/frames/${String(i).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64'));
  frames.push(metadata.timestamp);
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
await page.waitForTimeout(400);
const t0 = Date.now() / 1000;
const cues = [];
const wait = (s) => page.waitForTimeout(Math.round(s * 1000));
async function say(i, pad = 0) { // start line i (1-based); resolves when it ends plus pad
  cues.push({ line: i, at: Date.now() / 1000 - t0 });
  await wait(durations[i - 1] + pad);
}

// 1 Hook: meadow grows into a village
setTimeout(() => page.evaluate(() => stage.hookGrow()), 1300);
await say(1, .35);
await page.evaluate(() => stage.card('hook', false));
await page.evaluate((t) => void stage.note('Draw', t, 'Demo · simulated village history'), lines[1]);
await wait(.45);

// 2 Draw the route with a visible fingertip
const draw = g().evaluate(async (tiles) => {
  const c = document.getElementById('map');
  const r = c.getBoundingClientRect();
  c.setPointerCapture = () => {};
  const tip = document.createElement('div');
  Object.assign(tip.style, { position: 'fixed', width: '34px', height: '34px', borderRadius: '50%', border: '3px solid #913d25',
    background: 'rgba(145,61,37,.18)', pointerEvents: 'none', zIndex: 9, transform: 'translate(-50%,-50%)', transition: 'opacity .3s' });
  document.body.append(tip);
  const at = (t, f = 0, n = t) => {
    const x = (t % 28 + .5) * (1 - f) + (n % 28 + .5) * f, y = (Math.floor(t / 28) + .5) * (1 - f) + (Math.floor(n / 28) + .5) * f;
    return { clientX: r.left + x * r.width / 28, clientY: r.top + y * r.height / 24 };
  };
  const fire = (type, p) => { tip.style.left = `${p.clientX}px`; tip.style.top = `${p.clientY}px`;
    c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, ...p })); };
  fire('pointerdown', at(tiles[0]));
  for (let i = 1; i < tiles.length; i++) {
    for (const f of [.34, .67, 1]) { fire('pointermove', at(tiles[i - 1], f, tiles[i])); await new Promise((res) => setTimeout(res, 52)); }
  }
  fire('pointerup', at(tiles.at(-1)));
  setTimeout(() => { tip.style.opacity = '0'; }, 250);
}, route);
await say(2, .3);
await draw;

// 3 Walk
await page.evaluate((t) => void stage.note('Walk', t, 'Times are scored again on the server, never trusted from the client'), lines[2]);
await wait(.3);
await g().evaluate(async () => {
  const b = document.getElementById('walk').getBoundingClientRect();
  const tip = document.createElement('div');
  Object.assign(tip.style, { position: 'fixed', left: `${b.left + b.width / 2}px`, top: `${b.top + b.height / 2}px`, width: '34px', height: '34px',
    borderRadius: '50%', border: '3px solid #913d25', background: 'rgba(145,61,37,.18)', pointerEvents: 'none', zIndex: 9,
    transform: 'translate(-50%,-50%) scale(1)', transition: 'transform .18s, opacity .35s' });
  document.body.append(tip);
  await new Promise((r) => setTimeout(r, 160));
  tip.style.transform = 'translate(-50%,-50%) scale(.72)';
  await new Promise((r) => setTimeout(r, 160));
  document.getElementById('walk').click();
  tip.style.opacity = '0';
});
await say(3, .25);

// 4 Reveal and result card
await page.evaluate((t) => void stage.note('Reveal', t, 'Walks in this demo are simulated'), lines[3]);
await say(4, 1.1);

// 5 Overnight: scrub Rewind from day 1 to 20
await page.evaluate((t) => void stage.note('Overnight', t, 'Rewind · 20 simulated days'), lines[4]);
await g().evaluate(() => document.getElementById('rewind').click());
const scrub = g().evaluate(async (ms) => {
  const s = document.getElementById('archive-day');
  for (let d = 1; d <= 20; d++) { s.value = String(d); s.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, ms)); }
}, Math.round((durations[4] - .3) * 1000 / 20));
await say(5, .35);
await scrub;

// 6 Naming: day 9 the lane forms, day 10 it has a name; camera zooms in
await page.evaluate((t) => void stage.note('Name', t, 'Lane names in this demo are simulated'), lines[5]);
await page.evaluate(({ x, y }) => stage.zoom(x, y, 2.1), LANE);
const setDay = (d) => g().evaluate((day) => { const s = document.getElementById('archive-day'); s.value = String(day); s.dispatchEvent(new Event('input')); }, d);
await setDay(9);
setTimeout(() => setDay(10), 2400);
await say(6, .3);

// 7 Trailblazer
await page.evaluate((t) => void stage.note('Blaze', t, 'Flair is worn only when the player taps to wear it'), lines[6]);
await say(7, .1);
await page.evaluate(() => stage.zoom());
await wait(.45);

// 8 Results
await page.evaluate(() => stage.card('results', true));
await wait(.35);
await say(8, .45);

// 9 Villages
await page.evaluate(() => { stage.card('villages', true); stage.card('results', false); });
await wait(.25);
await say(9, .45);

// 10 End
await page.evaluate(() => { stage.card('end', true); stage.card('villages', false); });
await wait(.3);
await say(10, 1.6);

const end = Date.now() / 1000 - t0;
await cdp.send('Page.stopScreencast');
await page.waitForTimeout(300);
writeFileSync(`${ROOT}/frames.json`, JSON.stringify({ t0, end, frames }));
writeFileSync(`${ROOT}/cues.json`, JSON.stringify(cues));
console.log('frames', frames.length, 'length', end.toFixed(2), 'cues', cues.map((c) => c.at.toFixed(2)).join(' '));
await browser.close();
