// Captures the map stills used on the title and valley cards.
import { chromium } from 'playwright';
const out = `${process.env.WORK}/stage/`;
const base = `http://localhost:${process.env.PORT}`;
const browser = await chromium.launch();
// Elderdale fresh on Monday (day 14) and worn by Sunday (day 20); the Sunday of each simulated valley.
const shots = [['monday', 'days=14'], ['sunday', 'days=20'], ['v-ashley', 'days=6'], ['v-wrenford', 'days=13'], ['v-elderdale', 'days=20']];
for (const [name, query] of shots) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 840 }, deviceScaleFactor: 2 });
  await page.goto(`${base}/game.html?${query}`);
  await page.evaluate(() => { localStorage.setItem('wend-map-hint', 'seen'); });
  await page.reload();
  await page.waitForTimeout(1800);
  await page.evaluate(() => document.getElementById('rule-close')?.click());
  await page.locator('#map').screenshot({ path: `${out}${name}.png` });
}
await browser.close();
