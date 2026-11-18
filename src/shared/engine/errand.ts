import { costs } from './costs';
import { distance } from './terrain';
import { shortest } from './pathfind';
import { random } from './rng';
import { type Errand, type Weather, type World } from './types';

export function weatherFor(seed: string, date: string, day: number): Weather {
  if (date >= '2026-12-08' && date <= '2026-12-16') return 'snow';
  if (day === 1) return 'clear';
  const epochDay = Math.floor(Date.parse(date) / 86_400_000);
  const week = Math.floor(epochDay / 7);
  return epochDay % 7 === Math.floor(random(`${seed}:rain:${week}`)() * 7) ? 'rain' : 'clear';
}

export function errandFor(world: World, tiers: ArrayLike<number>, date: string, day: number, previous?: Errand): Errand {
  const weather = weatherFor(world.seed, date, day);
  const grid = costs(world, tiers, weather);
  const rand = random(`${world.seed}:errand:${day}`);
  const marks = world.landmarks;
  const weekday = new Date(date).getUTCDay();
  const ideal = weekday === 0 || weekday === 6 ? 19 : 14;
  const pairs = marks.flatMap(({ tile: start }) =>
    marks.filter(({ tile }) => tile !== start).map(({ tile: goal }) => ({
      start,
      goal,
      rank: Math.abs(distance(start, goal) - ideal) * .23 + rand() * 3 +
        (previous && (previous.start === start && previous.goal === goal ||
          previous.start === goal && previous.goal === start) ? 15 : 0),
    })));
  const candidates = day === 1 ? [{ start: marks[0].tile, goal: marks[1].tile }, ...pairs] : pairs.sort((a, b) => a.rank - b.rank);
  let fallback: Errand | undefined;

  for (const { start, goal } of candidates) {
    const path = shortest(grid, start, goal);
    if (!path) continue;
    const errand = { start, goal, par: path.time, weather };
    fallback ??= errand;
    if (day === 1 || (path.time >= 850 && path.time <= 3900 &&
      new Set(path.route.map((tile) => world.terrain[tile])).size >= 3)) return errand;
  }
  if (!fallback) throw new Error('Village has no reachable errand');
  return fallback;
}
