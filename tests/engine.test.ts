import { describe, expect, it } from 'vitest';
import { addDays, mondayOf, weekdayOf } from '../src/shared/engine/calendar';
import { boardFor, costs } from '../src/shared/engine/costs';
import { Runner, solve, walkRoute, type Task } from '../src/shared/engine/delivery';
import { WEEK, errandFor, planFor } from '../src/shared/engine/errand';
import { random } from '../src/shared/engine/rng';
import { FERRY_TIME, decodeRoute, encodeRoute, stars, stepCost, type Board } from '../src/shared/engine/route';
import { simulate, syntheticWalks } from '../src/shared/engine/simulate';
import { pack, unpack } from '../src/shared/engine/snapshot';
import {
  MAX_SIMILARITY, MEMORY_WEEKS, chooseValley, connected, generateWorld, similarity,
} from '../src/shared/engine/terrain';
import { AREA, ROUTE_LIMIT, tileAt, type Valley } from '../src/shared/engine/types';
import { foundingDay } from '../src/shared/engine/village';
import { addTraffic, wearOvernight } from '../src/shared/engine/wear';

const open = new Uint8Array(AREA);
const flat = (cost = 100) => ({
  grid: new Array<number>(AREA).fill(cost), slope: new Array<number>(AREA).fill(-1), ferry: null as Board['ferry'],
});

describe('calendar', () => {
  it('runs weeks Monday to Sunday in UTC', () => {
    expect(weekdayOf('2026-11-23')).toBe(0);
    expect(weekdayOf('2026-11-29')).toBe(6);
    expect(mondayOf('2026-11-29')).toBe('2026-11-23');
    expect(mondayOf('2026-11-23')).toBe('2026-11-23');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('weekly valleys', () => {
  it('builds the same valley from the same seed and Monday, and different ones elsewhere', () => {
    const valley = chooseValley('t5_test', '2026-11-23', []);
    expect(valley).toEqual(chooseValley('t5_test', '2026-11-25', []));
    const world = generateWorld('t5_test', valley);
    expect(world).toEqual(generateWorld('t5_test', { ...valley }));
    expect(world.terrain).not.toEqual(generateWorld('t5_other', chooseValley('t5_other', '2026-11-23', [])).terrain);
    expect(world.landmarks.length).toBeGreaterThanOrEqual(12);
    expect(connected(world)).toBe(true);
  });

  it('never repeats a layout within 16 weeks across two years', () => {
    for (const seed of ['t5_alder', 't5_birch']) {
      const history: Valley[] = [];
      const worlds = [];
      let monday = '2026-11-23';
      for (let week = 0; week < 104; week++) {
        const valley = chooseValley(seed, monday, history);
        history.push(valley);
        const world = generateWorld(seed, valley);
        expect(connected(world)).toBe(true);
        for (const earlier of worlds.slice(-MEMORY_WEEKS)) expect(similarity(world, earlier)).toBeLessThan(MAX_SIMILARITY);
        worlds.push(world);
        monday = addDays(monday, 7);
      }
      expect(new Set(history.map((valley) => valley.kind)).size).toBe(7);
    }
  }, 60_000);
});

describe('routes and deliveries', () => {
  it('prices steps, blocks corner cuts, and round-trips ferry hops', () => {
    const board = flat();
    const a = tileAt(1, 1);
    const b = tileAt(2, 2);
    expect(stepCost(board, a, b)).toBe(141);
    board.grid[tileAt(2, 1)] = Infinity;
    expect(stepCost(board, a, b)).toBe(Infinity);
    expect(stepCost(board, a, tileAt(5, 5))).toBe(Infinity);
    expect(stepCost(board, a, -1)).toBe(Infinity);
    board.ferry = [tileAt(3, 3), tileAt(20, 20)];
    expect(stepCost(board, tileAt(3, 3), tileAt(20, 20))).toBe(FERRY_TIME);
    const route = [tileAt(2, 3), tileAt(3, 3), tileAt(20, 20), tileAt(21, 21)];
    expect(decodeRoute(encodeRoute(route))).toEqual(route);
    for (const bad of ['zz', '000', '0a9', '0a8z', '']) expect(decodeRoute(bad)).toBeUndefined();
  });

  it('hands parcels over in order, waits for closed doors and respects the carry limit', () => {
    const board = flat();
    const [start, shop, door, goal] = [tileAt(0, 0), tileAt(2, 0), tileAt(4, 0), tileAt(6, 0)];
    const task: Task = {
      start, goal,
      parcels: [{ item: 'Wool', from: shop, to: door, opens: 1000 }, { item: 'Nails', from: null, to: door }],
      rules: { pickups: true, ferry: false, slopes: false, hours: true, capacity: 1 },
    };
    const line = Array.from({ length: 7 }, (_, x) => tileAt(x, 0));
    // With room for one parcel, the Nails leave A and the Wool stays at the shop.
    expect(walkRoute(board, task, line)).toBeUndefined();
    const runner = new Runner(board, task);
    for (const tile of line.slice(1, 5)) runner.step(tile);
    expect(runner.status).toEqual([0, 2]);
    expect(runner.stops.at(-1)).toMatchObject({ tile: door, wait: 0, delivered: [1] });
    const back = [...line.slice(0, 5), tileAt(3, 0), shop, tileAt(3, 0), door, tileAt(5, 0), goal];
    const trip = walkRoute(board, task, back)!;
    // The Wool reaches its door at 8.00s and waits until it opens at 10.00s.
    expect(trip.time).toBe(1200);
    expect(trip.stops.map((stop) => stop.tile)).toEqual([start, door, shop, door]);
    expect(trip.stops.at(-1)).toMatchObject({ at: 800, wait: 200, delivered: [0] });
    expect(walkRoute(board, { ...task, rules: { ...task.rules, hours: false } }, back)!.time).toBe(1000);
  });

  it('rejects routes that skip parcels, break adjacency, start elsewhere or run too long', () => {
    const board = flat();
    const [start, door, goal] = [tileAt(0, 0), tileAt(3, 3), tileAt(6, 0)];
    const task: Task = {
      start, goal, parcels: [{ item: 'Wool', from: null, to: door }],
      rules: { pickups: false, ferry: false, slopes: false, hours: false, capacity: 9 },
    };
    const straight = Array.from({ length: 7 }, (_, x) => tileAt(x, 0));
    expect(walkRoute(board, task, straight)).toBeUndefined();
    const good = [start, tileAt(1, 1), tileAt(2, 2), door, tileAt(4, 2), tileAt(5, 1), goal];
    expect(walkRoute(board, task, good)!.time).toBe(6 * 141);
    for (const bad of [[start, door, goal], good.slice(1), [...good, tileAt(5, 0)], [...good.slice(0, 3), 1.5, ...good.slice(3)],
      [start, ...new Array<number>(ROUTE_LIMIT).fill(start), goal]]) {
      expect(walkRoute(board, task, bad)).toBeUndefined();
    }
  });

  it('gives each power its effect and solves when a power is worth the detour', () => {
    const board = { ...flat(), rope: new Array<number>(AREA).fill(100) };
    // A wall of water down column 5, except one ford far to the south.
    for (let y = 0; y < 23; y++) board.grid[tileAt(5, y)] = Infinity;
    const [start, goal] = [tileAt(0, 0), tileAt(10, 0)];
    const rules = { pickups: false, ferry: false, slopes: false, hours: false, capacity: 9 };
    const row = (from: number, to: number, y = 0) => Array.from({ length: to - from + 1 }, (_, i) => tileAt(from + i, y));
    const rope: Task = { start, goal, parcels: [], rules, powers: [{ kind: 'rope', tile: tileAt(1, 0) }] };
    const across = row(0, 10);
    // Without the rope the water blocks the line; with it, the line wades straight over.
    expect(walkRoute(board, { ...rope, powers: [] }, across)).toBeUndefined();
    expect(walkRoute(board, rope, across)!.time).toBe(1000);
    expect(solve(board, rope)!.par).toBe(1000);
    // The horse makes every later step 40% faster.
    const swift: Task = { start, goal: tileAt(4, 0), parcels: [], rules, powers: [{ kind: 'swift', tile: tileAt(1, 0) }] };
    expect(walkRoute(board, swift, row(0, 4))!.time).toBe(100 + 3 * 60);
    // The clock takes 10s off the score but not off the clock that opening hours read.
    const clock: Task = { start, goal: tileAt(4, 0), parcels: [], rules, powers: [{ kind: 'clock', tile: tileAt(2, 1) }] };
    const detour = [start, tileAt(1, 0), tileAt(2, 1), tileAt(3, 0), tileAt(4, 0)];
    expect(walkRoute(board, clock, detour)).toMatchObject({ time: 0, clock: 2 * 100 + 2 * 141 });
    expect(walkRoute(board, clock, row(0, 4))!.time).toBe(400);
    expect(solve(board, clock)!.par).toBe(0);
    // A clock 12s away is not worth fetching.
    const far: Task = { ...clock, powers: [{ kind: 'clock', tile: tileAt(0, 7) }] };
    expect(solve(board, far)!.par).toBe(400);
  });

  it('solves every weekday exactly: the stored best route scores par', () => {
    for (let seed = 0; seed < 6; seed++) {
      const valley = chooseValley(`t5_${seed}`, '2026-11-23', []);
      const world = generateWorld(`t5_${seed}`, valley);
      let previous;
      for (let weekday = 0; weekday < 7; weekday++) {
        const date = addDays('2026-11-23', weekday);
        const errand = errandFor(world, open, date, weekday + 2, previous);
        previous = errand;
        const plan = WEEK[weekday];
        expect(errand.parcels).toHaveLength(plan.parcels);
        expect(errand.rules.ferry).toBe(plan.rules.ferry && Boolean(world.ferry));
        expect(errand.rules.capacity).toBe(plan.rules.capacity);
        const board = boardFor(world, open, errand.weather, errand.rules);
        const best = decodeRoute(errand.best)!;
        expect(walkRoute(board, errand, best)!.time).toBe(errand.par);
        expect(solve(board, errand)!.par).toBe(errand.par);
        expect(errand.insight).toBeGreaterThanOrEqual(0);
      }
    }
  }, 60_000);

  it('uses integer star thresholds and round-trips snapshots', () => {
    const bytes = Uint8Array.from({ length: AREA }, (_, i) => i % 256);
    expect(unpack(pack(bytes))).toEqual(bytes);
    expect(() => unpack('YQ==')).toThrow();
    expect([0, 1000, 1001, 1050, 1051].map((time) => stars(time, 1000))).toEqual([0, 3, 2, 2, 1]);
  });
});

describe('the village through the week', () => {
  it('founds day one on its own weekday’s plan and holds par for synthetic walks', () => {
    for (const seed of ['t5_alder', 't5_cedar']) {
      const { edition } = foundingDay(seed, '2026-11-18');
      expect(edition).toEqual(foundingDay(seed, '2026-11-18').edition);
      expect(planFor(1, edition.date)).toBe(WEEK[weekdayOf(edition.date)]);
      expect(edition.errand.parcels).toHaveLength(WEEK[weekdayOf(edition.date)].parcels);
      const world = generateWorld(seed, edition.valley);
      const board = boardFor(world, unpack(edition.tiers), edition.errand.weather, edition.errand.rules);
      const rand = random(seed);
      for (const walk of Object.values(syntheticWalks(seed, edition, 30))) {
        const route = decodeRoute(walk.route)!;
        expect(walkRoute(board, edition.errand, route)!.time).toBe(walk.time);
        expect(walk.time).toBeGreaterThanOrEqual(edition.errand.par);
        const index = 1 + Math.floor(rand() * (route.length - 2));
        route.splice(index, 1, tileAt(0, 0) === route[index - 1] ? tileAt(27, 23) : tileAt(0, 0));
        expect(walkRoute(board, edition.errand, route)).toBeUndefined();
      }
    }
  });

  it('evolves paths and footbridges, then wears inactive ground back', () => {
    const { edition } = foundingDay('t5_wear', '2026-11-23');
    const world = generateWorld('t5_wear', edition.valley);
    const tile = world.terrain.indexOf('grass', 30);
    const ford = world.terrain.indexOf('ford');
    const traffic = new Float64Array(AREA);
    for (let i = 0; i < 40; i++) addTraffic(traffic, [0, tile, ford, 0]);
    const first = wearOvernight(world, open, open, traffic, 40);
    expect(first.tiers[tile]).toBe(1);
    let state = first;
    for (let i = 0; i < 3; i++) state = wearOvernight(world, state.wear, state.tiers, traffic, 40);
    expect(state.tiers[tile]).toBe(2);
    if (ford >= 0) expect(state.tiers[ford]).toBe(3);
    const quiet = new Float64Array(AREA);
    for (let i = 0; i < 21; i++) state = wearOvernight(world, state.wear, state.tiers, quiet, 0);
    expect(state.tiers[tile]).toBe(0);
  });

  it('wears lanes in within each week, resets on Monday and grows harder toward Sunday', () => {
    const { archive } = simulate('wend-demo', 21, 30);
    expect(archive).toHaveLength(21);
    const mondays = archive.filter((edition) => edition.weekday === 0);
    expect(mondays.length).toBeGreaterThanOrEqual(3);
    expect(new Set(archive.map((edition) => edition.valley.monday)).size).toBe(4);
    for (const monday of mondays) {
      expect(unpack(monday.tiers).every((tier) => tier === 0)).toBe(true);
      expect(monday.lanes).toHaveLength(0);
    }
    const sundays = archive.filter((edition) => edition.weekday === 6);
    for (const sunday of sundays) {
      expect(unpack(sunday.tiers).filter((tier) => tier >= 2).length).toBeGreaterThan(20);
      expect(sunday.errand.parcels.length).toBeGreaterThan(mondays[0].errand.parcels.length);
    }
    expect(archive.some((edition) => edition.lanes.some((lane) => lane.name))).toBe(true);
    const insight = (weekday: number) => {
      const days = archive.filter((edition) => edition.weekday === weekday);
      return days.reduce((sum, edition) => sum + edition.errand.insight, 0) / days.length;
    };
    expect(insight(6)).toBeGreaterThan(insight(0));
    const world = generateWorld('wend-demo', archive[0].valley);
    const clear = costs(world, open, 'clear');
    expect(costs(world, open, 'snow').some((cost, i) => cost > clear[i])).toBe(true);
  }, 60_000);
});
