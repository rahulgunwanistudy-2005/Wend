import { detectLanes } from './lanes';
import { errandFor } from './errand';
import { decodeRoute } from './route';
import { pack, unpack } from './snapshot';
import { addTraffic, wearOvernight } from './wear';
import { villagers } from './villagers';
import { AREA, type Edition, type Lane, type Walk, type World } from './types';

export function foundingDay(world: World, date: string) {
  const empty = new Uint8Array(AREA);
  const edition: Edition = { day: 1, date, tiers: pack(empty), errand: errandFor(world, empty, date, 1), lanes: [], villageStreak: 0 };
  return { edition, wear: pack(empty) };
}

export function advanceVillage(
  world: World, edition: Edition, wear: string, walks: Record<string, Walk>, date: string,
) {
  const traffic = new Float64Array(AREA);
  const entries = Object.entries(walks);
  const day = edition.day + 1;
  const tiers = unpack(edition.tiers);
  const npcWeight = 0.58 / (1 + entries.length / 14);
  for (const route of villagers(world, tiers, edition.errand, edition.day)) addTraffic(traffic, route, npcWeight);
  const routes = entries.flatMap(([user, walk]) => {
    const route = decodeRoute(walk.route);
    if (!route) return [];
    addTraffic(traffic, route);
    return [{ user, at: walk.at, tiles: new Set(route) }];
  });
  const next = wearOvernight(world, unpack(wear), tiers, traffic, entries.length);
  const lanes = detectLanes(world, next.tiers, edition.lanes, day);
  const blazers: Record<string, string> = {};
  for (const lane of lanes.filter((lane) => lane.formed === day)) {
    const threshold = Math.ceil(lane.tiles.length * .55);
    const first = routes.filter((route) => lane.tiles.filter((tile) => route.tiles.has(tile)).length >= threshold)
      .sort((a, b) => a.at - b.at || a.user.localeCompare(b.user))[0];
    if (first) blazers[lane.id] = first.user;
  }
  const updated: Edition = {
    day, date, tiers: pack(next.tiers), lanes,
    errand: errandFor(world, next.tiers, date, day, edition.errand),
    villageStreak: entries.length >= 3 ? edition.villageStreak + 1 : 0,
  };
  return { edition: updated, wear: pack(next.wear), blazers };
}

export function laneTitle(lane: Pick<Lane, 'from' | 'to'>) {
  return `${lane.from} to ${lane.to}`;
}

export function errandTitle(world: World, edition: Edition) {
  const name = (tile: number) => world.landmarks.find((mark) => mark.tile === tile)?.name ?? 'Landmark';
  return `${name(edition.errand.start)} → ${name(edition.errand.goal)}`;
}
