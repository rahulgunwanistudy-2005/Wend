// Captures the map stills used on the title, results and village cards.
import { chromium } from 'playwright';
const out = `${process.env.WORK}/stage/`;
const base = `http://localhost:${process.env.PORT}`;
const browser = await chromium.launch();
const shots = [['day1', 'days=1'], ['day20', 'days=20'], ['v-alder', 'seed=alder-hollow&days=20'],
  ['v-birch', 'seed=birch-end&days=20'], ['v-cedar', 'seed=cedar-ford&days=20']];
for (const [name, query] of shots) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 840 }, deviceScaleFactor: 2 });
  await page.goto(`${base}/game.html?${query}`);
  await page.evaluate(() => localStorage.setItem('wend-map-hint', 'seen'));
  await page.reload();
  await page.waitForTimeout(1800);
  await page.locator('#map').screenshot({ path: `${out}${name}.png` });
}
await browser.close();
