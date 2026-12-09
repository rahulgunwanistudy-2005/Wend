// Plays the Wend demo in time with the narration and records it.
// Output: frames/*.jpg, frames.json (timestamps), cues.json (narration starts).
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const ROOT = process.env.WORK;
const STAGE = `http://localhost:${process.env.PORT}/stage.html`;
const lines = readFileSync(`${ROOT}/vo/lines.txt`, 'utf8').trim().split('\n');
const durations = readFileSync(`${ROOT}/vo/durations.txt`, 'utf8').trim().split('\n').map((l) => Number(l.split(' ')[1]));
// Friday, day 18 of the demo. A nearest-first route (73.52s, one star) locks in on its own;
// then the best route, which takes the horse, the rope and the clock, sets a new best at par (36.71s).
const plain = [487, 514, 542, 570, 598, 627, 628, 629, 602, 603, 604, 605, 578, 551, 524, 496, 468, 440, 413, 386, 385, 384, 383, 354, 325,
  296, 268, 240, 211, 210, 209, 208, 235, 263, 290, 289, 288, 287, 286, 285, 284, 257, 258, 230, 202, 174, 145, 116, 87, 59, 87, 116, 145,
  174, 203, 232, 260, 289, 318, 319, 292, 293, 294, 295, 296, 325, 354, 383, 412, 440, 468, 496, 524, 551];
const best = [487, 488, 489, 490, 491, 492, 493, 494, 495, 524, 553, 554, 583, 612, 583, 554, 553, 524, 496, 468, 440, 413, 386, 385, 384,
  383, 354, 325, 296, 268, 240, 211, 210, 209, 237, 265, 292, 319, 346, 373, 372, 371, 370, 342, 313, 284, 256, 228, 199, 171, 143, 115, 87,
  59, 87, 116, 145, 174, 203, 232, 260, 289, 318, 346, 373, 400, 429, 458, 486, 514, 542, 570, 598, 627, 628, 629, 602, 603, 604, 605, 578, 551];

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

// Ring a control in the game for a moment, without clicking it.
const pulse = (selector, ms = 1800) => g().evaluate(async ([target, ms]) => {
  const node = document.querySelector(target);
  if (!node) return;
  const b = node.getBoundingClientRect();
  const ring = document.createElement('div');
  Object.assign(ring.style, { position: 'fixed', left: `${b.left - 6}px`, top: `${b.top - 6}px`, width: `${b.width + 12}px`,
    height: `${b.height + 12}px`, borderRadius: '999px', border: '3px solid #913d25', pointerEvents: 'none', zIndex: 9,
    transition: 'opacity .4s', boxShadow: '0 0 0 6px rgba(145,61,37,.15)' });
  document.body.append(ring);
  await new Promise((r) => setTimeout(r, ms));
  ring.style.opacity = '0';
  setTimeout(() => ring.remove(), 450);
}, [selector, ms]);

// Draw a route with a visible fingertip, spread over `seconds`.
const draw = (tiles, seconds, delay = 0) => (async () => {
  await wait(delay);
  await g().evaluate(async ([tiles, step]) => {
    const c = document.getElementById('map');
    const r = c.getBoundingClientRect();
    c.setPointerCapture = () => {};
    const tip = document.createElement('div');
    Object.assign(tip.style, { position: 'fixed', width: '34px', height: '34px', borderRadius: '50%', border: '3px solid #913d25',
      background: 'rgba(145,61,37,.18)', pointerEvents: 'none', zIndex: 9, transform: 'translate(-50%,-50%)', transition: 'opacity .3s' });
    document.body.append(tip);
    const at = (t) => ({ clientX: r.left + (t % 28 + .5) * r.width / 28, clientY: r.top + (Math.floor(t / 28) + .5) * r.height / 24 });
    const fire = (type, p) => { tip.style.left = `${p.clientX}px`; tip.style.top = `${p.clientY}px`;
      c.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, ...p })); };
    fire('pointerdown', at(tiles[0]));
    for (let i = 1; i < tiles.length; i++) {
      fire('pointermove', at(tiles[i])); await new Promise((res) => setTimeout(res, step));
    }
    fire('pointerup', at(tiles.at(-1)));
    setTimeout(() => { tip.style.opacity = '0'; }, 250);
  }, [tiles, Math.round(seconds * 1000 / tiles.length)]);
})();
const resultShown = () => g().waitForFunction(() => !document.getElementById('result').hidden, null, { timeout: 20000 });
const result = () => g().evaluate(() => ['result-time', 'result-stars', 'result-note'].map((id) => document.getElementById(id).textContent).join(' | '));

// 1–2 Hook: Monday's fresh valley crossfades to the same valley worn in by Sunday
setTimeout(() => page.evaluate(() => stage.hookGrow()), 1600);
await say(1, .25);
await say(2, .4);
await page.evaluate(() => stage.card('hook', false));

// 3 The map: A and the numbered doors
await page.evaluate((t) => void stage.note('How to play', t, 'Friday’s round · 5 parcels'), lines[2]);
setTimeout(() => void tap('rule-close'), 600);
await say(3, .15);

// 4 Pickups: ring the first chip that has to be collected
await page.evaluate((t) => void stage.note('Pickups', t, 'A chip like “Gate → Well”: collect at Gate, then deliver to Well.'), lines[3]);
setTimeout(() => void pulse('.chip.waiting-pickup', Math.round(durations[3] * 900)), 300);
await say(4, .15);

// 5–6 Draw a plain nearest-first route while the rules are explained
await page.evaluate((t) => void stage.note('Draw', t, 'One line. Every door, then B.'), lines[4]);
const first = draw(plain, durations[4] + durations[5] - .4, .3);
await say(5, .15);
await page.evaluate((t) => void stage.note('Terrain', t, 'Roads are quick. Water, rock and forest cost time.'), lines[5]);
await say(6, .1);
await first;
await resultShown();
console.log('first run:', await result());

// 7–8 It locks in by itself; run again
await page.evaluate((t) => void stage.note('Locked in', t, 'Every finished run counts. The faster one is kept.'), lines[6]);
await say(7, .2);
await page.evaluate((t) => void stage.note('Run again', t, 'Unlimited runs. Your best stands.'), lines[7]);
setTimeout(() => void tap('again'), Math.round(durations[7] * 820));
await say(8, .15);

// 9–10 Powers: the best route takes the horse, the rope and the clock
await page.evaluate((t) => void stage.note('Powers', t, 'Clock · 10s off\nHorse · every later step 40% faster\nRope · cross water and rocks'), lines[8]);
const second = draw(best, durations[8] - .3, .2);
await say(9, .1);
await second;
await resultShown();
console.log('second run:', await result());
await page.evaluate((t) => void stage.note('Par', t, 'Three stars only at par.'), lines[9]);
await say(10, .3);

// 11 Secret par and the leaderboard
await page.evaluate((t) => void stage.note('Fair play', t, 'Par and the best route appear when the day closes. Leaderboard walkers here are simulated.'), lines[10]);
setTimeout(() => void tap('show-board'), Math.round(durations[10] * 500));
await say(11, .5);

// 12 Roads stay, doors move: Rewind Monday to Friday of this valley
await page.evaluate((t) => void stage.note('All week', t, 'Rewind · Monday to Friday of one valley · simulated'), lines[11]);
await g().evaluate(() => document.getElementById('rewind').click());
await wait(.2);
const scrub = g().evaluate(async (ms) => {
  const s = document.getElementById('archive-day');
  for (let d = 14; d <= 18; d++) { s.value = String(d); s.dispatchEvent(new Event('input')); await new Promise((r) => setTimeout(r, ms)); }
}, Math.round((durations[11] + .2) * 1000 / 5));
await say(12, .35);
await scrub;

// 13 Difficulty results
await page.evaluate(() => stage.card('results', true));
await wait(.35);
await say(13, .45);

// 14 Fairness, flair and the next valley
await page.evaluate(() => { stage.card('villages', true); stage.card('results', false); });
await wait(.25);
await say(14, .45);

// 15 End
await page.evaluate(() => { stage.card('end', true); stage.card('villages', false); });
await wait(.3);
await say(15, 1.8);

const end = Date.now() / 1000 - t0;
await cdp.send('Page.stopScreencast');
await page.waitForTimeout(300);
writeFileSync(`${ROOT}/frames.json`, JSON.stringify({ t0, end, frames }));
writeFileSync(`${ROOT}/cues.json`, JSON.stringify(cues));
console.log('frames', frames.length, 'length', end.toFixed(2), 'cues', cues.map((c) => c.at.toFixed(2)).join(' '));
await browser.close();
