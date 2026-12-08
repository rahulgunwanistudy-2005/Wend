import type { Board } from './route';
import type { Rules, Terrain, Weather, World } from './types';

const base: Record<Terrain, number> = {
  grass: 91, meadow: 118, woods: 165, ford: 196, water: Infinity, rock: Infinity,
};

// Centiseconds keep the same integer score in browsers and on the server.
export function costs(world: World, tiers: ArrayLike<number>, weather: Weather): number[] {
  return world.terrain.map((terrain, tile) => {
    const tier = tiers[tile] ?? 0;
    if (tier === 3 && terrain === 'ford') return weather === 'snow' ? 63 : 51;
    if (!Number.isFinite(base[terrain])) return Infinity;
    let time = tier === 2 ? 49 : tier === 1 ? 66 : base[terrain];
    if (weather === 'rain' && world.low[tile]) time += tier === 2 ? 11 : 42;
    if (weather === 'snow') time += tier ? 17 : 29;
    return time;
  });
}

// Wading water or climbing rock with the rope.
export const ROPE_COST: Partial<Record<Terrain, number>> = { water: 205, rock: 235 };

// The rules switch the valley's ferry and slopes on as the week goes on.
export function boardFor(world: World, tiers: ArrayLike<number>, weather: Weather, rules?: Pick<Rules, 'ferry' | 'slopes'>): Board {
  const grid = costs(world, tiers, weather);
  return {
    grid,
    slope: rules?.slopes ? world.slope : null,
    ferry: rules?.ferry ? world.ferry : null,
    rope: grid.map((cost, tile) => Number.isFinite(cost) ? cost : ROPE_COST[world.terrain[tile]] ?? cost),
  };
}
