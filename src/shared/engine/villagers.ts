import { costs } from './costs';
import { shortest } from './pathfind';
import { random } from './rng';
import { AREA, type Errand, type World } from './types';

export function villagers(world: World, tiers: ArrayLike<number>, errand: Errand, day: number): number[][] {
  const rand = random(`${world.seed}:villagers:${day}`);
  const grid = costs(world, tiers, errand.weather);
  return Array.from({ length: 8 }, (_, index) => {
    const a = Math.floor(rand() * world.landmarks.length);
    const b = (a + 1 + Math.floor(rand() * (world.landmarks.length - 1))) % world.landmarks.length;
    const start = index < 3 ? errand.start : world.landmarks[a].tile;
    const goal = index < 3 ? errand.goal : world.landmarks[b].tile;
    const noise = Array.from({ length: AREA }, () => Math.floor(rand() * 103));
    return shortest(grid, start, goal, noise)?.route ?? [];
  });
}
