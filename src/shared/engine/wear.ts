import { AREA, type World } from './types';

export function addTraffic(grid: Float64Array, route: readonly number[], weight = 1) {
  for (const tile of route.slice(1, -1)) grid[tile] += weight;
}

export function wearOvernight(world: World, wear: Uint8Array, oldTiers: Uint8Array, traffic: Float64Array, players: number) {
  const normalized = Math.max(1, 2 + players * .65);
  const marks = new Set(world.landmarks.map((mark) => mark.tile));
  const nextWear = new Uint8Array(AREA);
  const tiers = new Uint8Array(AREA);

  for (let tile = 0; tile < AREA; tile++) {
    const terrain = world.terrain[tile];
    if (marks.has(tile) || terrain === 'water' || terrain === 'rock') continue;
    const added = Math.min(39, Math.round(traffic[tile] * 28 / normalized));
    const worn = Math.min(190, Math.floor(wear[tile] * .9) + added);
    nextWear[tile] = worn;
    if (terrain === 'ford') {
      tiers[tile] = worn >= (oldTiers[tile] === 3 ? 21 : 54) ? 3 : 0;
    } else {
      tiers[tile] = worn >= 53 && terrain !== 'woods' ? 2 : worn >= 24 ? 1 : 0;
    }
  }
  return { wear: nextWear, tiers };
}
