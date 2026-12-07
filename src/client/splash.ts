import { generateWorld } from '../shared/engine/terrain';
import { villagers } from '../shared/engine/villagers';
import { unpack } from '../shared/engine/snapshot';
import { errandTitle } from '../shared/engine/village';
import { api, host, preview } from './game/api';
import { createMap } from './game/render';

const expand = document.querySelector<HTMLButtonElement>('#expand')!;
const count = document.querySelector<HTMLElement>('#splash-count')!;
const map = createMap(document.querySelector<HTMLCanvasElement>('#splash-map')!);

void Promise.all([api.today(), host]).then(([today, reddit]) => {
  const world = generateWorld(today.seed);
  const early = today.edition.day === 1
    ? villagers(world, unpack(today.edition.tiers), today.edition.errand, 1) : undefined;
  const render = () => {
    map.set(world, today.edition);
    map.draw({ villagers: early });
  };
  render();
  void document.fonts.ready.then(render);
  document.querySelector('#splash-day')!.textContent = `Day ${today.edition.day}`;
  document.querySelector('#splash-title')!.textContent = errandTitle(world, today.edition);
  document.querySelector<HTMLElement>('#splash-preview')!.hidden = !preview;
  count.textContent = preview ? `${today.players - Number(Boolean(today.walk))} simulated walks` :
    `${today.players} ${today.players === 1 ? 'walk' : 'walks'} today`;
  if (today.closed) expand.textContent = 'View this edition';
  if (today.walk && !today.closed) expand.textContent = 'See your walk';
  expand.disabled = false;
  expand.addEventListener('click', (event) => {
    if (preview) location.href = `./game.html${location.search}`;
    else reddit?.requestExpandedMode(event, 'game');
  });
}).catch(() => {
  count.textContent = 'The village map did not load. Reopen this post to try again.';
});
