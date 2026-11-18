import { AREA, HEIGHT, WIDTH, type Landmark, type World, tileAt, xy } from './types';
import { hash, random } from './rng';

export function distance(a: number, b: number): number {
  const [ax, ay] = xy(a);
  const [bx, by] = xy(b);
  return Math.hypot(ax - bx, ay - by);
}

export function generateWorld(seed: string): World {
  const rand = random(`${seed}:land`);
  const phase = rand() * Math.PI * 2;
  const forest = [
    [5 + rand() * 3, 6, 5], [20, 17 + rand() * 3, 5],
    [23, 6, 4], [4, 16 + rand() * 3, 4],
  ];
  const fordX = [6 + Math.floor(rand() * 3), 12 + Math.floor(rand() * 3), 20 + Math.floor(rand() * 3)];
  const river = (x: number) => 11.4 + Math.sin(x * .28 + phase) * 2.4 + (x - 14) * .085;
  const elevation = (x: number, y: number) =>
    Math.sin(x * .37 + phase) * .5 + Math.cos(y * .47 - phase) * .5;
  const definitions: [string, Landmark['icon'], number, number][] = [
    ['Gate', 'gate', 4, 20], ['Well', 'well', 18, 4], ['Mill', 'mill', 7, 8],
    ['Bakery', 'bakery', 11, 18], ['Orchard', 'orchard', 5, 4],
    ['Pond', 'pond', 22, 19], ['Chapel', 'chapel', 23, 8],
  ];
  const landmarks = definitions.map(([name, icon, x, nominalY]) => {
    const north = nominalY < 11;
    const varyX = x + Math.floor(rand() * 3) - 1;
    const varyY = nominalY + Math.floor(rand() * 3) - 1;
    const safeY = north ? Math.min(varyY, Math.floor(river(varyX) - 3)) : Math.max(varyY, Math.ceil(river(varyX) + 3));
    return { name, icon, tile: tileAt(varyX, safeY) };
  });
  const pond = landmarks.find((mark) => mark.icon === 'pond')!;
  const [pondX, pondY] = xy(pond.tile);
  const cells = Array.from({ length: AREA }, (_, index) => {
    const [x, y] = xy(index);
    const band = Math.abs(y - river(x));
    const roll = rand();
    if (band < 1.14) return fordX.some((ford) => Math.abs(ford - x) <= 1) ? 'ford' : 'water';
    if (Math.hypot((x - pondX - 1.8) / 2.8, (y - pondY + 1.35) / 2.05) < 1) return 'water';
    if (landmarks.some((mark) => distance(index, mark.tile) < 2.15)) return 'grass';
    if (forest.some(([fx, fy, size]) => Math.hypot(x - fx, y - fy) < size + (roll - .5) * 2.3)) return 'woods';
    if (roll < .035 && y > 1 && x > 1 && y < HEIGHT - 2 && x < WIDTH - 2) return 'rock';
    return elevation(x, y) + roll > .78 ? 'meadow' : 'grass';
  });
  // Keep every landmark passable if a pond edge overlaps its clearing.
  for (const { tile } of landmarks) cells[tile] = 'grass';
  const low = cells.map((_, tile) => {
    const [x, y] = xy(tile);
    return Math.abs(y - river(x)) < 3.4 && hash(`${seed}:${tile}:mud`) % 5 !== 0;
  });
  return { seed, terrain: cells, low, landmarks };
}
