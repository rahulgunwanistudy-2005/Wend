import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { boardFor } from '../src/shared/engine/costs';
import { Runner, walkRoute } from '../src/shared/engine/delivery';
import { neighbors, type Board } from '../src/shared/engine/route';
import { simulate } from '../src/shared/engine/simulate';
import { unpack } from '../src/shared/engine/snapshot';
import { distance, generateWorld } from '../src/shared/engine/terrain';
import { AREA, ROUTE_LIMIT, type Edition } from '../src/shared/engine/types';

// A lived-in week, so worn paths, bridges, the ferry, hillsides, opening hours
// and the carry limit all take part in scoring.
const { archive } = simulate('t5_lived', 9, 30);
// Every day of the week has powers on the map, so random routes take them too.
const cases = archive.slice(1).map((edition: Edition) => {
  const world = generateWorld('t5_lived', edition.valley);
  return { edition, board: boardFor(world, unpack(edition.tiers), edition.errand.weather, edition.errand.rules) };
});

// Picks the next stop at random among the places that would change something,
// then walks there along a random path that leans toward it (choosing among the
// three nearest open neighbours). Most samples end as complete, valid routes.
function randomRoute(board: Board, edition: Edition, choices: number[]) {
  const runner = new Runner(board, edition.errand);
  let next = 0;
  const choose = (count: number) => choices[next++ % choices.length] % count;
  while (!runner.finished && runner.route.length < ROUTE_LIMIT - 1) {
    // Powers count as places worth visiting too.
    const targets = [...runner.targets(), ...runner.powersLeft];
    const target = targets[choose(targets.length)];
    const seen = new Set([runner.tile]);
    while (runner.tile !== target && runner.route.length < ROUTE_LIMIT - 1) {
      const options = neighbors(runner.ground, runner.tile).map(([tile]) => tile).filter((tile) => !seen.has(tile))
        .sort((a, b) => distance(a, target) - distance(b, target)).slice(0, 3);
      if (!options.length) return runner.route;
      const step = options[choose(options.length)];
      seen.add(step);
      runner.step(step);
    }
  }
  return runner.route;
}

describe('engine properties', () => {
  it('never lets a valid delivery route beat par', () => {
    let completed = 0;
    fc.assert(fc.property(
      fc.integer({ min: 0, max: cases.length - 1 }),
      fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 8, maxLength: 40 }),
      (which, choices) => {
        const { edition, board } = cases[which];
        const trip = walkRoute(board, edition.errand, randomRoute(board, edition, choices));
        if (!trip) return;
        completed++;
        expect(trip.time).toBeGreaterThanOrEqual(edition.errand.par);
      },
    ), { numRuns: 800, seed: 7 });
    expect(completed).toBeGreaterThan(200);
  });

  it('always rejects routes with gaps, foreign tiles or a missing finish', () => {
    fc.assert(fc.property(
      fc.integer({ min: 0, max: cases.length - 1 }),
      fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 8, maxLength: 40 }),
      fc.integer({ min: 1, max: 10_000 }),
      fc.constantFrom('gap', 'foreign', 'truncate'),
      (which, choices, at, mutation) => {
        const { edition, board } = cases[which];
        const route = randomRoute(board, edition, choices);
        if (!walkRoute(board, edition.errand, route)) return;
        const index = 1 + at % (route.length - 1);
        const broken = [...route];
        if (mutation === 'gap') broken.splice(index, 0, (route[index] + 2 * 28 + 2) % AREA);
        if (mutation === 'foreign') broken[index] = [-1, AREA, 0.5][at % 3];
        if (mutation === 'truncate') broken.length = index;
        expect(walkRoute(board, edition.errand, broken)).toBeUndefined();
      },
    ), { numRuns: 300, seed: 11 });
  });
});
