import { WEEKDAYS } from '../shared/engine/calendar';
import { NEW_TODAY } from '../shared/engine/errand';
import { VALLEY_KINDS } from '../shared/engine/terrain';
import { villagers } from '../shared/engine/villagers';
import { unpack } from '../shared/engine/snapshot';
import { api, host, preview } from './game/api';
import { createMap } from './game/render';

const expand = document.querySelector<HTMLButtonElement>('#expand')!;
const count = document.querySelector<HTMLElement>('#splash-count')!;
const map = createMap(document.querySelector<HTMLCanvasElement>('#splash-map')!);

void Promise.all([api.today(), host]).then(([today, reddit]) => {
  const { edition } = today;
  const world = today.world;
  const first = edition.day === 1 || edition.weekday === 0;
  const early = first ? villagers(world, unpack(edition.tiers), edition.errand, edition.day) : undefined;
  const render = () => {
    map.set(world, edition);
    map.draw({ villagers: early });
  };
  render();
  void document.fonts.ready.then(render);
  const parcels = edition.errand.parcels.length;
  document.querySelector('#splash-day')!.textContent = `Day ${edition.day} · ${world.name}`;
  document.querySelector('#splash-title')!.textContent = `${WEEKDAYS[edition.weekday]}: ${parcels} parcels`;
  const rule = edition.day === 1 ? NEW_TODAY[0] : NEW_TODAY[edition.weekday];
  document.querySelector('#splash-rule')!.innerHTML = '';
  const strong = document.createElement('b');
  strong.textContent = first ? `New valley: ${VALLEY_KINDS[world.valley.kind]}.` : `New today: ${rule.title}.`;
  document.querySelector('#splash-rule')!.append(strong, ` ${first ? 'Fresh ground, no roads yet.' : rule.text}`);
  document.querySelector<HTMLElement>('#splash-preview')!.hidden = !preview;
  const walkers = preview ? today.players - Number(Boolean(today.walk)) : today.players;
  const best = today.leader !== null && Number.isFinite(today.leader) ? ` · best ${(today.leader / 100).toFixed(2)}s` : '';
  count.textContent = `${walkers} ${preview ? 'simulated ' : ''}${walkers === 1 ? 'walker' : 'walkers'}${best}`;
  if (today.closed) expand.textContent = 'View this round';
  if (today.walk && !today.closed) expand.textContent = 'See your round';
  expand.disabled = false;
  expand.addEventListener('click', (event) => {
    if (preview) location.href = `./game.html${location.search}`;
    else reddit?.requestExpandedMode(event, 'game');
  });
}).catch(() => {
  count.textContent = 'The valley map did not load. Reopen this post to try again.';
});
