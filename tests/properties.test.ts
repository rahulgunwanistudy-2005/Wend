import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { costs } from '../src/shared/engine/costs';
import { neighbors, validateRoute } from '../src/shared/engine/route';
import { unpack } from '../src/shared/engine/snapshot';
import { distance, generateWorld } from '../src/shared/engine/terrain';
import { AREA, xy } from '../src/shared/engine/types';
import { foundingDay } from '../src/shared/engine/village';
import { simulate } from '../src/shared/engine/simulate';

// Worlds include a lived-in day so path tiers and bridges are part of the cost grid.
const editions = (() => {
  const plain = ['t5_oak', 't5_ash', 't5_elm'].map((seed) => {
    const world = generateWorld(seed);
    return { world, edition: foundingDay(world, '2026-11-18').edition };
  });
  const { world, archive } = simulate('t5_lived', 14, 30);
  return [...plain, { world, edition: archive.at(-1)! }];
})();

// A random self-avoiding walk that leans toward the goal (choosing among the
// three nearest open neighbours) so most samples are complete routes.
function randomWalk(grid: number[], start: number, goal: number, choices: number[]) {
  const route = [start];
  const seen = new Set(route);
  for (const choice of choices) {
    const options = neighbors(grid, route.at(-1)!).map(([tile]) => tile).filter((tile) => !seen.has(tile))
      .sort((a, b) => distance(a, goal) - distance(b, goal)).slice(0, 3);
    if (!options.length) break;
    const next = options[choice % options.length];
    route.push(next);
    seen.add(next);
    if (next === goal) break;
  }
  return route;
}

describe('engine properties', () => {
  it('never lets a valid route beat par', () => {
    let completed = 0;
    fc.assert(fc.property(
      fc.constantFrom(...editions), fc.array(fc.nat(), { minLength: 300, maxLength: 400 }),
      ({ world, edition }, choices) => {
        const { start, goal, par, weather } = edition.errand;
        const grid = costs(world, unpack(edition.tiers), weather);
        const route = randomWalk(grid, start, goal, choices);
        const time = validateRoute(grid, route, start, goal);
        if (route.at(-1) === goal) {
          completed++;
          expect(time).toBeGreaterThanOrEqual(par);
        } else expect(time).toBeUndefined();
      }), { numRuns: 400 });
    expect(completed).toBeGreaterThan(100);
  });

  it('always rejects routes with gaps, repeats, foreign endpoints or impassable tiles', () => {
    fc.assert(fc.property(
      fc.constantFrom(...editions),
      fc.array(fc.integer({ min: -2, max: AREA + 2 }), { minLength: 0, maxLength: 40 }),
      ({ world, edition }, middle) => {
        const { start, goal, weather } = edition.errand;
        const grid = costs(world, unpack(edition.tiers), weather);
        const route = [start, ...middle, goal];
        const adjacent = route.every((tile, i) => {
          if (!i) return true;
          if (!Number.isInteger(tile) || tile < 0 || tile >= AREA) return false;
          const [x, y] = xy(route[i - 1]);
          const [nx, ny] = xy(tile);
          return Math.max(Math.abs(x - nx), Math.abs(y - ny)) === 1;
        });
        const passable = route.every((tile) => Number.isFinite(grid[tile]));
        const unique = new Set(route).size === route.length;
        if (!adjacent || !passable || !unique) expect(validateRoute(grid, route, start, goal)).toBeUndefined();
      }), { numRuns: 600 });
  });
});
