import { costs } from './costs';
import { shortest } from './pathfind';
import { random } from './rng';
import { encodeRoute, routeTime, stars } from './route';
import { unpack } from './snapshot';
import { generateWorld } from './terrain';
import { AREA, type Edition, type Walk, type World } from './types';
import { advanceVillage, foundingDay } from './village';

export function syntheticWalks(world: World, edition: Edition, count: number): Record<string, Walk> {
  const rand = random(`${world.seed}:demo:${edition.day}`);
  const { start, goal, weather, par } = edition.errand;
  const grid = costs(world, unpack(edition.tiers), weather);
  return Object.fromEntries(Array.from({ length: count }, (_, index) => {
    const dispersion = 36 + rand() * 186;
    const penalties = Array.from({ length: AREA }, () => Math.floor(rand() * dispersion));
    const route = shortest(grid, start, goal, penalties)!.route;
    const time = routeTime(grid, route);
    return [`simulation-${index}`, { route: encodeRoute(route), time, stars: stars(time, par), at: index }];
  }));
}

export function simulate(seed: string, days: number, people: number) {
  const world = generateWorld(seed);
  const archive: Edition[] = [];
  let state = foundingDay(world, '2026-11-17');
  const titles = ['Juniper Walk', 'Hedgerow Lane', 'Millbrook Way', 'Larkspur Row', 'Bell Lane'];
  let names = 0;
  for (let i = 0; i < days; i++) {
    archive.push(state.edition);
    const walks = syntheticWalks(world, state.edition, people);
    const date = new Date(Date.UTC(2026, 10, 18 + i)).toISOString().slice(0, 10);
    const next = advanceVillage(world, state.edition, state.wear, walks, date);
    next.edition.lanes = next.edition.lanes.map((lane) =>
      lane.formed === state.edition.day ? { ...lane, name: titles[names++ % titles.length] } : lane);
    state = next;
  }
  return { world, archive };
}
