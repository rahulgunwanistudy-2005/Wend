import { WEEKDAYS } from '../shared/engine/calendar';
import { NEW_TODAY } from '../shared/engine/errand';
import type { Today } from '../shared/protocol';
import { api, chooseRound, host, navigate, preview } from './game/api';
import { createMap } from './game/render';

const expand = document.querySelector<HTMLButtonElement>('#expand')!;
const count = document.querySelector<HTMLElement>('#splash-count')!;
const best = document.querySelector<HTMLElement>('#splash-best')!;
const shared = document.querySelector<HTMLButtonElement>('#reddit-round')!;
const map = createMap(document.querySelector<HTMLCanvasElement>('#splash-map')!);
const seconds = (centiseconds: number) => `${(centiseconds / 100).toFixed(2)}s`;

function show(today: Today) {
  const { edition, world } = today;
  const first = edition.day === 1 || edition.weekday === 0;
  const render = () => {
    map.set(world, edition);
    map.draw({});
  };
  render();
  void document.fonts.ready.then(render);
  const parcels = edition.errand.parcels.length;
  document.querySelector('#splash-day')!.textContent = `Day ${edition.day} · ${world.name}`;
  document.querySelector('#splash-title')!.textContent = `${WEEKDAYS[edition.weekday]}: ${parcels} parcels`;
  const rule = NEW_TODAY[edition.weekday];
  document.querySelector('#splash-rule')!.innerHTML = '';
  const strong = document.createElement('b');
  strong.textContent = first ? `New valley · ${rule.title}.` : `New today: ${rule.title}.`;
  document.querySelector('#splash-rule')!.append(strong, ` ${rule.text}`);
  document.querySelector<HTMLElement>('#splash-preview')!.hidden = !preview;
  const walkers = preview ? today.players - Number(Boolean(today.walk)) : today.players;
  const leader = today.leader !== null && Number.isFinite(today.leader) ? ` · fastest ${seconds(today.leader)}` : '';
  count.textContent = `${walkers} ${preview ? 'simulated ' : ''}${walkers === 1 ? 'player' : 'players'} today${leader}`;
  best.hidden = !today.walk;
  if (today.walk) {
    const stars = '★'.repeat(today.walk.stars) + '☆'.repeat(3 - today.walk.stars);
    best.textContent = `Your best ${seconds(today.walk.time)} ${stars}`;
  }
  moved = today.closed && today.currentDay !== edition.day && today.todayPost ? today.todayPost : '';
  if (today.closed) count.textContent = `Day ${edition.day} is over${moved ? ` · Day ${today.currentDay} is open now` : ''}`;
  expand.textContent = moved ? `Play Day ${today.currentDay}` : today.closed ? 'See how this round ended' : today.walk ? 'Beat your best' : 'Play today’s round';
  expand.disabled = false;
}

// The card stays loaded while the game is open in expanded mode, so it reloads
// whenever it regains focus (Devvit's signal for returning inline).
let loading = false;
let moved = '';
async function load() {
  if (loading) return;
  loading = true;
  try { show(await api.today()); }
  catch { if (expand.disabled) count.textContent = 'The valley map did not load. Reopen this post to try again.'; }
  finally { loading = false; }
}
void load();
void api.redditRound().then((info) => {
  if (!info.available) return;
  shared.textContent = info.players ? `All of Reddit · ${info.players} playing` : 'All of Reddit';
  shared.title = 'One round for everyone on Reddit, with a Reddit-wide leaderboard';
  shared.hidden = false;
}).catch(() => undefined);
shared.addEventListener('click', async (event) => {
  chooseRound(true);
  (await host)?.requestExpandedMode(event, 'game');
});
window.addEventListener('focus', () => void load());
document.addEventListener('visibilitychange', () => { if (!document.hidden) void load(); });

expand.addEventListener('click', async (event) => {
  chooseRound(false);
  if (moved) void navigate(moved);
  else if (preview) location.href = `./game.html${location.search}`;
  else (await host)?.requestExpandedMode(event, 'game');
});
