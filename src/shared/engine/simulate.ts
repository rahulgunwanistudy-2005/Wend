import { boardFor } from './costs';
import { habit, habitFields, walkRoute, type Task } from './delivery';
import { random } from './rng';
import { decodeRoute, encodeRoute, stars } from './route';
import { unpack } from './snapshot';
import { distance, generateWorld } from './terrain';
import type { Edition, Valley, Walk } from './types';
import { advanceVillage, foundingDay } from './village';

// Simulated players for the demo and for tuning. Each picks stops by a habit
// (the best order, nearest first, or straight-line nearest) and walks legs by
// true time, by eye (fewest tiles) or by keeping to worn ground.
export function syntheticWalks(seed: string, edition: Edition, count: number): Record<string, Walk> {
  const rand = random(`${seed}:demo:${edition.day}`);
  const { errand } = edition;
  const task: Task = errand;
  const board = boardFor(worldOf(seed, edition), unpack(edition.tiers), errand.weather, errand.rules);
  const fields = habitFields(board);
  const bestRoute = decodeRoute(errand.best) ?? [];
  const bestStops = walkRoute(board, task, bestRoute)?.stops.map((stop) => stop.tile) ?? [];
  return Object.fromEntries(Array.from({ length: count }, (_, index) => {
    const skill = rand();
    const legs = rand();
    const paths = legs < .45 ? fields.board : legs < .8 ? fields.flat : fields.roads;
    let cursor = 1;
    const result = habit(board, task, (runner, targets) => {
      if (skill > .7) {
        while (cursor < bestStops.length && !targets.includes(bestStops[cursor])) cursor++;
        if (cursor < bestStops.length) return bestStops[cursor++];
      }
      const measure = skill > .3 ? (a: number, b: number) => fields.board.time(a, b) : distance;
      const shuffled = rand() < .15 ? targets[Math.floor(rand() * targets.length)] : undefined;
      return shuffled ?? targets.reduce((a, b) => measure(runner.tile, b) < measure(runner.tile, a) ? b : a);
    }, paths);
    const route = Number.isFinite(result.time) ? result.route : bestRoute;
    const time = Number.isFinite(result.time) ? result.time : errand.par;
    return [`simulation-${index}`, { route: encodeRoute(route), time, stars: stars(time, errand.par), at: index }];
  }));
}

const worldOf = (seed: string, edition: Edition) => generateWorld(seed, edition.valley);

export function simulate(seed: string, days: number, people: number, start = '2026-11-17') {
  const archive: Edition[] = [];
  const history: Valley[] = [];
  let state = foundingDay(seed, start);
  const titles = ['Juniper Walk', 'Hedgerow Lane', 'Millbrook Way', 'Larkspur Row', 'Bell Lane', 'Thistle Run', 'Kingfisher Path'];
  let names = 0;
  for (let i = 0; i < days; i++) {
    archive.push(state.edition);
    if (i === days - 1) break;
    const walks = syntheticWalks(seed, state.edition, people);
    const date = new Date(Date.parse(`${start}T00:00:00Z`) + (i + 1) * 86_400_000).toISOString().slice(0, 10);
    const next = advanceVillage(seed, state.edition, state.wear, walks, date, history);
    if (next.newValley) history.push(state.edition.valley);
    next.edition.lanes = next.edition.lanes.map((lane) =>
      lane.formed === state.edition.day ? { ...lane, name: titles[names++ % titles.length] } : lane);
    state = next;
  }
  return { world: worldOf(seed, archive.at(-1)!), archive };
}
