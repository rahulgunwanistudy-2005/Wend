// Plays the Wend demo in time with the narration and records it.
// Output: frames/*.jpg, frames.json (timestamps), cues.json (narration starts).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const ROOT = process.env.WORK;
const STAGE = `http://localhost:${process.env.PORT}/stage.html`;
const lines = readFileSync(`${ROOT}/vo/lines.txt`, 'utf8').trim().split('\n');
const durations = readFileSync(`${ROOT}/vo/durations.txt`, 'utf8').trim().split('\n').map((l) => Number(l.split(' ')[1]));
// Friday, day 18 of the demo: a good route that misses par by 1.95s (2 stars), so the reveal has something to teach.
const route = [423, 396, 369, 342, 314, 286, 258, 230, 202, 174, 145, 116, 87, 59, 87, 116, 145, 174, 202, 230, 258, 286, 314, 342,
  369, 398, 426, 455, 484, 513, 541, 569, 596, 595, 594, 593, 620, 619, 618, 619, 620, 621, 622, 623, 596, 569, 570, 598, 570, 542,
  514, 486, 487, 516, 517, 546, 547, 548, 549, 522, 495, 496, 468, 440, 413, 385, 386, 413, 440, 468, 496, 524, 553, 582, 611, 612,
  611, 582, 553, 524, 496, 468, 440, 413, 384, 383, 354, 325, 296];

rmSync(`${ROOT}/frames`, { recursive: true, force: true });
mkdirSync(`${ROOT}/frames`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(STAGE);
await page.evaluate(() => document.fonts.ready);
await page.evaluate(() => { localStorage.clear(); });
await page.evaluate(() => { document.getElementById('game').src = 'game.html?days=18'; });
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
const tap = (id) => g().evaluate(async (target) => {
  const node = document.getElementById(target);
  if (!node) throw new Error(`missing #${target} in ${location.href}: ${document.body.innerText.slice(0, 120)}`);
  const b = node.getBoundingClientRect();
  const tip = document.createElement('div');
  Object.assign(tip.style, { position: 'fixed', left: `${b.left + b.width / 2}px`, top: `${b.top + b.height / 2}px`, width: '34px', height: '34px',
    borderRadius: '50%', border: '3px solid #913d25', background: 'rgba(145,61,37,.18)', pointerEvents: 'none', zIndex: 9,
    transform: 'translate(-50%,-50%) scale(1)', transition: 'transform .18s, opacity .35s' });
  document.body.append(tip);
  await new Promise((r) => setTimeout(r, 160));
  tip.style.transform = 'translate(-50%,-50%) scale(.72)';
  await new Promise((r) => setTimeout(r, 160));
  node.click();
  tip.style.opacity = '0';
  setTimeout(() => tip.remove(), 400);
}, id);

// 1 Hook: Monday's fresh valley crossfades to the same valley worn in by Sunday
setTimeout(() => page.evaluate(() => stage.hookGrow()), 1300);
await say(1, .35);
await page.evaluate(() => stage.card('hook', false));
await page.evaluate((t) => void stage.note('Deliver', t, 'Friday’s round · 4 parcels · simulated walkers'), lines[1]);
await wait(.4);

// 2 The rule card, then draw the round with a visible fingertip
setTimeout(() => void tap('rule-close'), 1500);
const draw = (async () => {
  await wait(2.1);
  await g().evaluate(async (tiles) => {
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
      fire('pointermove', at(tiles[i])); await new Promise((res) => setTimeout(res, 58));
    }
    fire('pointerup', at(tiles.at(-1)));
    setTimeout(() => { tip.style.opacity = '0'; }, 250);
  }, route);
})();
await say(2, .2);

// 3 Par stays hidden
await page.evaluate((t) => void stage.note('Hidden par', t, 'Your time updates as you draw. Par does not.'), lines[2]);
await say(3, .1);
await draw;

// 4 Walk, while the week's rules are named
await page.evaluate((t) => void stage.note('This week', t,
  'Mon · deliveries\nTue · pickups\nWed · the ferry\nThu · hillsides\nFri · opening hours\nSat · carry two\nSun · everything'), lines[3]);
await tap('walk');
await say(4, .1);
await g().waitForFunction(() => !document.getElementById('end-panel').hidden, null, { timeout: 15000 });
await wait(.2);

// 5 Reveal: par, the gap explained, then the best route drawn
await page.evaluate((t) => void stage.note('Reveal', t, 'Leaderboard walkers in this demo are simulated'), lines[4]);
setTimeout(() => void tap('show-best'), Math.round(durations[4] * 600));
await say(5, 1.2);

// 6 Roads stay, doors move: Rewind Monday to Friday of this valley
await page.evaluate((t) => void stage.note('All week', t, 'Rewind · Elderdale, Monday to Friday · simulated'), lines[5]);
await g().evaluate(() => document.getElementById('rewind').click());
const scrub = g().evaluate(async (ms) => {
  const s = document.getElementById('archive-day');
  for (let d = 14; d <= 18; d++) { s.value = String(d); s.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, ms)); }
}, Math.round((durations[5] + .2) * 1000 / 5));
await say(6, .35);
await scrub;

// 7 Results
await page.evaluate(() => stage.card('results', true));
await wait(.35);
await say(7, .45);

// 8 Valleys
await page.evaluate(() => { stage.card('villages', true); stage.card('results', false); });
await wait(.25);
await say(8, .45);

// 9 End
await page.evaluate(() => { stage.card('end', true); stage.card('villages', false); });
await wait(.3);
await say(9, 1.6);

const end = Date.now() / 1000 - t0;
await cdp.send('Page.stopScreencast');
await page.waitForTimeout(300);
writeFileSync(`${ROOT}/frames.json`, JSON.stringify({ t0, end, frames }));
writeFileSync(`${ROOT}/cues.json`, JSON.stringify(cues));
console.log('frames', frames.length, 'length', end.toFixed(2), 'cues', cues.map((c) => c.at.toFixed(2)).join(' '));
await browser.close();
