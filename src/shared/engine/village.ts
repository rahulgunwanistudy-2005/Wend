import { WEEKDAYS, mondayOf, weekdayOf } from './calendar';
import { errandFor } from './errand';
import { detectLanes } from './lanes';
import { decodeRoute } from './route';
import { pack, unpack } from './snapshot';
import { chooseValley, generateWorld } from './terrain';
import { addTraffic, wearOvernight } from './wear';
import { villagers } from './villagers';
import { AREA, type Edition, type Lane, type Valley, type Walk } from './types';

export function foundingDay(seed: string, date: string, history: readonly Valley[] = []) {
  const valley = chooseValley(seed, date, history);
  const world = generateWorld(seed, valley);
  const empty = new Uint8Array(AREA);
  const edition: Edition = {
    day: 1, date, weekday: weekdayOf(date), valley, tiers: pack(empty),
    errand: errandFor(world, empty, date, 1), lanes: [], villageStreak: 0,
  };
  return { edition, wear: pack(empty) };
}

// Settles one day. Walks wear the ground; on Monday a new valley replaces the
// old one, which stays in the archive with the roads it ended the week with.
export function advanceVillage(
  seed: string, edition: Edition, wear: string, walks: Record<string, Walk>, date: string, history: readonly Valley[] = [],
) {
  const world = generateWorld(seed, edition.valley);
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
  const villageStreak = entries.length >= 3 ? edition.villageStreak + 1 : 0;
  const blazers: Record<string, string> = {};

  if (mondayOf(date) !== edition.valley.monday) {
    const valley = chooseValley(seed, date, [...history, edition.valley]);
    const fresh = generateWorld(seed, valley);
    const empty = new Uint8Array(AREA);
    const next: Edition = {
      day, date, weekday: weekdayOf(date), valley, tiers: pack(empty), lanes: [], villageStreak,
      errand: errandFor(fresh, empty, date, day),
    };
    return { edition: next, wear: pack(empty), blazers, newValley: true };
  }

  const next = wearOvernight(world, unpack(wear), tiers, traffic, entries.length);
  const lanes = detectLanes(world, next.tiers, edition.lanes, day);
  for (const lane of lanes.filter((lane) => lane.formed === day)) {
    const threshold = Math.ceil(lane.tiles.length * .55);
    const first = routes.filter((route) => lane.tiles.filter((tile) => route.tiles.has(tile)).length >= threshold)
      .sort((a, b) => a.at - b.at || a.user.localeCompare(b.user))[0];
    if (first) blazers[lane.id] = first.user;
  }
  const updated: Edition = {
    day, date, weekday: weekdayOf(date), valley: edition.valley, tiers: pack(next.tiers), lanes,
    errand: errandFor(world, next.tiers, date, day, edition.errand), villageStreak,
  };
  return { edition: updated, wear: pack(next.wear), blazers, newValley: false };
}

export function laneTitle(lane: Pick<Lane, 'from' | 'to'>) {
  return `${lane.from} to ${lane.to}`;
}

export function errandTitle(edition: Edition) {
  const count = edition.errand.parcels.length;
  return `${WEEKDAYS[edition.weekday]} · ${count} ${count === 1 ? 'delivery' : 'deliveries'}`;
}
