import { boardFor } from './costs';
import { shortest } from './pathfind';
import { random } from './rng';
import { AREA, type Errand, type World } from './types';

// Simulated villagers run their own small errands between landmarks. They keep
// the first day of each valley from looking empty and add a little traffic.
export function villagers(world: World, tiers: ArrayLike<number>, errand: Errand, day: number): number[][] {
  const rand = random(`${world.seed}:${world.valley.monday}:villagers:${day}`);
  const board = boardFor(world, tiers, errand.weather);
  const marks = world.landmarks.filter((mark) => mark.icon !== 'cottage');
  return Array.from({ length: 8 }, (_, index) => {
    const a = Math.floor(rand() * marks.length);
    const b = (a + 1 + Math.floor(rand() * (marks.length - 1))) % marks.length;
    const start = index < 3 ? errand.start : marks[a].tile;
    const goal = index < 3 ? errand.goal : marks[b].tile;
    const noise = Array.from({ length: AREA }, () => Math.floor(rand() * 103));
    return shortest(board, start, goal, noise)?.route ?? [];
  });
}
