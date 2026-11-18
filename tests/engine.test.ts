import { describe, expect, it } from 'vitest';
import { costs } from '../src/shared/engine/costs';
import { errandFor } from '../src/shared/engine/errand';
import { shortest } from '../src/shared/engine/pathfind';
import { random } from '../src/shared/engine/rng';
import { decodeRoute, encodeRoute, stars, stepCost, validateRoute } from '../src/shared/engine/route';
import { simulate, syntheticWalks } from '../src/shared/engine/simulate';
import { pack, unpack } from '../src/shared/engine/snapshot';
import { generateWorld } from '../src/shared/engine/terrain';
import { AREA, tileAt } from '../src/shared/engine/types';
import { foundingDay } from '../src/shared/engine/village';
import { addTraffic, wearOvernight } from '../src/shared/engine/wear';

describe('deterministic village engine', () => {
  it('varies worlds by subreddit and generates the same day for the same seed', () => {
    const a = generateWorld('t5_test');
    expect(a).toEqual(generateWorld('t5_test'));
    expect(a.terrain).not.toEqual(generateWorld('t5_different').terrain);
    const state = foundingDay(a, '2026-11-18');
    expect(state).toEqual(foundingDay(a, '2026-11-18'));
    expect(state.edition.errand.start).toBe(a.landmarks[0].tile);
    expect(state.edition.errand.goal).toBe(a.landmarks[1].tile);
  });

  it('finds reachable, certified routes across worlds and both weather modifiers', () => {
    for (let seed = 0; seed < 28; seed++) {
      const world = generateWorld(`t5_${seed}`);
      const open = new Uint8Array(AREA);
      const first = errandFor(world, open, '2026-11-18', 1);
      for (let day = 0; day < 5; day++) {
        const errand = errandFor(world, open, `2026-12-1${day}`, day + 2, first);
        const grid = costs(world, open, errand.weather);
        const par = shortest(grid, errand.start, errand.goal)!;
        expect(par.time).toBe(errand.par);
        expect(validateRoute(grid, par.route, errand.start, errand.goal)).toBe(par.time);
        expect(decodeRoute(encodeRoute(par.route))).toEqual(par.route);
      }
      expect(costs(world, open, 'snow')[first.goal]).toBeGreaterThan(costs(world, open, 'clear')[first.goal]);
      expect(costs(world, open, 'rain').some((cost, i) => cost > costs(world, open, 'clear')[i])).toBe(true);
    }
  });

  it('rejects gaps, repeated tiles, invalid indices, excessive length and diagonal cuts through obstacles', () => {
    const grid = new Array<number>(AREA).fill(100);
    const a = tileAt(1, 1);
    const b = tileAt(2, 2);
    expect(stepCost(grid, a, b)).toBe(141);
    grid[tileAt(2, 1)] = Infinity;
    expect(validateRoute(grid, [a, b], a, b)).toBeUndefined();
    expect(validateRoute(grid, [a, tileAt(1, 2), b], a, b)).toBe(200);
    for (const route of [[a, tileAt(10, 10), b], [a, a, b], [a, -1, b], [a, AREA, b], [a, NaN, b],
      [a, ...new Array<number>(AREA).fill(a), b]]) {
      expect(validateRoute(grid, route, a, b)).toBeUndefined();
    }
    expect(decodeRoute('zz')).toBeUndefined();
    expect(decodeRoute('000')).toBeUndefined();
  });

  it('holds par and route round-trips for seeded noisy walks, rejecting mutated routes', () => {
    for (const seed of ['t5_alder', 't5_birch', 't5_cedar', 't5_holly']) {
      const world = generateWorld(seed);
      const { edition } = foundingDay(world, '2026-11-18');
      const errand = edition.errand;
      const grid = costs(world, unpack(edition.tiers), errand.weather);
      const rand = random(seed);
      for (const walk of Object.values(syntheticWalks(world, edition, 44))) {
        const route = decodeRoute(walk.route)!;
        expect(validateRoute(grid, route, errand.start, errand.goal)).toBe(walk.time);
        expect(walk.time).toBeGreaterThanOrEqual(errand.par);
        const index = 1 + Math.floor(rand() * (route.length - 2));
        route[index] = route[index - 1];
        expect(validateRoute(grid, route, errand.start, errand.goal)).toBeUndefined();
      }
    }
  });

  it('evolves paths and footbridges, then wears inactive ground back', () => {
    const world = generateWorld('t5_wear');
    const tile = world.terrain.indexOf('grass', 30);
    const ford = world.terrain.indexOf('ford');
    const traffic = new Float64Array(AREA);
    for (let i = 0; i < 40; i++) {
      addTraffic(traffic, [0, tile, ford, 0]);
    }
    const open = new Uint8Array(AREA);
    const first = wearOvernight(world, open, open, traffic, 40);
    expect(first.tiers[tile]).toBe(1);
    let state = first;
    for (let i = 0; i < 3; i++) state = wearOvernight(world, state.wear, state.tiers, traffic, 40);
    expect(state.tiers[tile]).toBe(2);
    expect(state.tiers[ford]).toBe(3);
    const quiet = new Float64Array(AREA);
    for (let i = 0; i < 21; i++) state = wearOvernight(world, state.wear, state.tiers, quiet, 0);
    expect(state.tiers[tile]).toBe(0);
    expect(state.tiers[ford]).toBe(0);
  });

  it('round-trips full byte snapshots and uses integer star thresholds', () => {
    const bytes = Uint8Array.from({ length: AREA }, (_, i) => i % 256);
    expect(unpack(pack(bytes))).toEqual(bytes);
    expect(() => unpack('YQ==')).toThrow();
    expect([0, 1050, 1051, 1200, 1201].map((time) => stars(time, 1000))).toEqual([0, 3, 2, 2, 1]);
  });

  it('builds multiple named lanes through a repeatable 30-day simulation', () => {
    const { archive } = simulate('wend-demo', 30, 40);
    expect(archive).toHaveLength(30);
    expect(archive[0].lanes).toHaveLength(0);
    expect(archive.some((edition) => edition.lanes.some((lane) => lane.name))).toBe(true);
    expect(archive.some((edition) => unpack(edition.tiers).includes(3))).toBe(true);
    expect(archive.some((edition) => edition.errand.weather === 'rain')).toBe(true);
    expect(archive.some((edition) => edition.errand.weather === 'snow')).toBe(true);
    expect(unpack(archive[29].tiers).filter((tier) => tier > 0).length).toBeGreaterThan(30);
  });
});
