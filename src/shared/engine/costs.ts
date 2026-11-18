import type { Terrain, Weather, World } from './types';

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
