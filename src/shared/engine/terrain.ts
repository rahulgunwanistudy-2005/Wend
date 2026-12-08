import { mondayOf, weekNumber } from './calendar';
import { costs } from './costs';
import { field } from './pathfind';
import { hash, random, shuffle } from './rng';
import {
  AREA, HEIGHT, WIDTH, inBounds, tileAt, xy, type Landmark, type Terrain, type Valley, type ValleyKind, type World,
} from './types';

export function distance(a: number, b: number): number {
  const [ax, ay] = xy(a);
  const [bx, by] = xy(b);
  return Math.hypot(ax - bx, ay - by);
}

export const VALLEY_KINDS: Record<ValleyKind, string> = {
  river: 'River valley', 'twin-rivers': 'Twin rivers', lake: 'Lake village', ridges: 'Ridgeback hills',
  marsh: 'Fenmarsh', forest: 'Deepwood', oxbow: 'Oxbow bend',
};
const KINDS = Object.keys(VALLEY_KINDS) as ValleyKind[];
const LANDMARKS: [string, Landmark['icon']][] = [
  ['Gate', 'gate'], ['Well', 'well'], ['Mill', 'mill'], ['Bakery', 'bakery'],
  ['Orchard', 'orchard'], ['Pond', 'pond'], ['Chapel', 'chapel'],
];
const FAMILIES = ['Ashby', 'Bramble', 'Carrow', 'Dunn', 'Ellery', 'Fenwick', 'Garth', 'Hollis', 'Ivers', 'Kettle',
  'Larkin', 'Merrow', 'Nettle', 'Oakes', 'Pell', 'Quill', 'Rook', 'Sorrel', 'Thorne', 'Underhill', 'Vane', 'Wren', 'Yarrow', 'Fable'];
const PREFIX = ['Alder', 'Ash', 'Birch', 'Bram', 'Cold', 'Elder', 'Fern', 'Hazel', 'Holly', 'Lark', 'Linden', 'Oak',
  'Rush', 'Thorn', 'Willow', 'Wren', 'Heron', 'Moss'];
const SUFFIX = ['brook', 'combe', 'dale', 'field', 'ford', 'hollow', 'mere', 'stead', 'wick', 'ley', 'cott', 'bourne'];
export const COTTAGES = 9;
// Two valleys within 16 weeks (about four months) may share at most this much
// of their water, rock, woods and landmark layout.
export const MAX_SIMILARITY = .4;
export const MEMORY_WEEKS = 16;

type Band = { center: (x: number) => number; fords: number[] };

function bands(kind: ValleyKind, rand: () => number): Band[] {
  const phase = rand() * Math.PI * 2;
  const spread = (count: number, from: number, to: number) => Array.from({ length: count }, (_, i) =>
    Math.round(from + (to - from) * (i + .5) / count + (rand() - .5) * 3));
  const tilt = (rand() - .5) * .2;
  const river = (y: number, amplitude: number, fords: number[]) => ({
    center: (x: number) => y + Math.sin(x * .28 + phase) * amplitude + (x - 14) * tilt,
    fords,
  });
  switch (kind) {
    case 'river': case 'forest': case 'marsh':
      return [river(9.6 + rand() * 4.6, 1.6 + rand() * 1.4, spread(3, 3, 25))];
    case 'twin-rivers': {
      const upper = 5.6 + rand() * 2.2;
      const lower = 15.4 + rand() * 2.2;
      return [
        { center: (x) => upper + Math.sin(x * .31 + phase) * 1.3, fords: spread(2, 3, 25) },
        { center: (x) => lower + Math.cos(x * .26 - phase) * 1.4, fords: spread(2, 3, 25) },
      ];
    }
    case 'oxbow': {
      const from = 3 + rand() * 3;
      const to = 17 + rand() * 4;
      const flip = rand() < .5;
      return [{
        center: (x) => {
          const t = (flip ? WIDTH - 1 - x : x) / (WIDTH - 1);
          return from + (to - from) * t + Math.sin(x * .5 + phase) * 2.6;
        },
        fords: spread(3, 2, 26),
      }];
    }
    case 'lake': {
      const y = rand() < .5 ? 4 + rand() * 2 : 18 + rand() * 2;
      return [{ center: (x) => y + Math.sin(x * .4 + phase) * .8, fords: spread(2, 2, 26) }];
    }
    case 'ridges':
      return [];
  }
}

export function generateWorld(seed: string, valley: Valley): World {
  const key = `${seed}|${valley.monday}|${valley.salt}|${valley.kind}`;
  const cached = worlds.get(key);
  if (cached) return cached;
  const world = build(seed, valley);
  worlds.set(key, world);
  if (worlds.size > 48) worlds.delete(worlds.keys().next().value!);
  return world;
}
const worlds = new Map<string, World>();

function build(seed: string, valley: Valley): World {
  const { kind } = valley;
  const rand = random(`${seed}:${valley.monday}:${valley.salt}:land`);
  const terrain: Terrain[] = new Array(AREA).fill('grass');
  const water = (tile: number) => terrain[tile] === 'water' || terrain[tile] === 'ford';

  for (const band of bands(kind, rand)) {
    for (let tile = 0; tile < AREA; tile++) {
      const [x, y] = xy(tile);
      if (Math.abs(y - band.center(x)) < 1.14) {
        terrain[tile] = band.fords.some((ford) => Math.abs(ford - x) <= 1) ? 'ford' : 'water';
      }
    }
  }
  if (kind === 'lake') {
    const cx = 10 + rand() * 8, cy = 10 + rand() * 4, rx = 4.6 + rand() * 1.6, ry = 3.2 + rand() * 1.2;
    for (let tile = 0; tile < AREA; tile++) {
      const [x, y] = xy(tile);
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + (rand() - .5) * .28 < 1) terrain[tile] = 'water';
    }
  }
  if (kind === 'marsh') {
    for (let i = 0; i < 11; i++) {
      const px = 2 + rand() * 24, py = 2 + rand() * 20, r = .8 + rand() * .9;
      for (let tile = 0; tile < AREA; tile++) {
        const [x, y] = xy(tile);
        if (Math.hypot(x - px, y - py) < r && terrain[tile] === 'grass') terrain[tile] = 'water';
      }
    }
  }
  if (kind === 'ridges') {
    for (let i = 0; i < 3; i++) {
      const angle = rand() * Math.PI;
      const length = 9 + rand() * 7;
      const sx = 4 + rand() * 20, sy = 3 + rand() * 18;
      const gaps = [rand() * .7 + .1, rand() * .4 + .55];
      for (let step = 0; step <= length * 2; step++) {
        const t = step / (length * 2);
        if (gaps.some((gap) => Math.abs(t - gap) < .07)) continue;
        const x = Math.round(sx + Math.cos(angle) * (t - .5) * length);
        const y = Math.round(sy + Math.sin(angle) * (t - .5) * length);
        if (inBounds(x, y)) terrain[tileAt(x, y)] = 'rock';
      }
    }
  }

  const woodsCount = kind === 'forest' ? 7 : kind === 'marsh' ? 2 : 4;
  const forest = Array.from({ length: woodsCount }, () =>
    [2 + rand() * 24, 2 + rand() * 20, (kind === 'forest' ? 3.6 : 2.6) + rand() * 2.2]);
  const phase = rand() * Math.PI * 2;
  const meadow = kind === 'marsh' ? .38 : .78;
  for (let tile = 0; tile < AREA; tile++) {
    if (terrain[tile] !== 'grass') continue;
    const [x, y] = xy(tile);
    const roll = rand();
    if (forest.some(([fx, fy, size]) => Math.hypot(x - fx, y - fy) < size + (roll - .5) * 2.3)) terrain[tile] = 'woods';
    else if (roll < .03 && y > 1 && x > 1 && y < HEIGHT - 2 && x < WIDTH - 2) terrain[tile] = 'rock';
    else if (Math.sin(x * .37 + phase) * .5 + Math.cos(y * .47 - phase) * .5 + roll > meadow) terrain[tile] = 'meadow';
  }

  // Landmarks, spaced out, away from the edge and off the water.
  const landmarks: Landmark[] = [];
  const free = (tile: number, gap: number) => !water(tile) && terrain[tile] !== 'rock' &&
    landmarks.every((mark) => distance(mark.tile, tile) >= gap);
  const place = (gaps: number[], margin: number) => {
    for (const gap of gaps) {
      for (let attempt = 0; attempt < 160; attempt++) {
        const tile = tileAt(margin + Math.floor(rand() * (WIDTH - margin * 2)), margin + Math.floor(rand() * (HEIGHT - margin * 2)));
        if (free(tile, gap)) return tile;
      }
    }
    return undefined;
  };
  for (const [name, icon] of LANDMARKS) {
    const tile = place([6.2, 5, 4], 2);
    if (tile !== undefined) landmarks.push({ name, icon, tile });
  }
  const families = shuffle(FAMILIES, rand);
  for (let i = 0; i < COTTAGES; i++) {
    const tile = place([3.6, 3, 2.4], 1);
    if (tile !== undefined) landmarks.push({ name: `${families[i]} cottage`, icon: 'cottage', tile });
  }

  const pond = landmarks.find((mark) => mark.icon === 'pond');
  if (pond) {
    const [px, py] = xy(pond.tile);
    const dx = px > WIDTH / 2 ? -1.8 : 1.8;
    for (let tile = 0; tile < AREA; tile++) {
      const [x, y] = xy(tile);
      if (Math.hypot((x - px - dx) / 2.4, (y - py + 1.35) / 1.8) < 1) terrain[tile] = 'water';
    }
  }
  for (const mark of landmarks) {
    const radius = mark.icon === 'cottage' ? 1.1 : 2.15;
    for (let tile = 0; tile < AREA; tile++) {
      if (distance(tile, mark.tile) < radius && terrain[tile] !== 'ford' && (terrain[tile] !== 'water' || distance(tile, mark.tile) < 1.5)) {
        terrain[tile] = 'grass';
      }
    }
  }

  // Hillsides: one downhill direction across a patch of open ground.
  const slope = new Array<number>(AREA).fill(-1);
  const hills = kind === 'ridges' ? 3 : 2;
  for (let i = 0; i < hills; i++) {
    const hx = 4 + rand() * 20, hy = 3 + rand() * 18, r = 2.8 + rand() * 1.9;
    const direction = Math.floor(rand() * 8);
    for (let tile = 0; tile < AREA; tile++) {
      const [x, y] = xy(tile);
      if (Math.hypot(x - hx, (y - hy) * 1.15) < r && (terrain[tile] === 'grass' || terrain[tile] === 'meadow')) {
        slope[tile] = direction;
      }
    }
  }
  for (const mark of landmarks) slope[mark.tile] = -1;

  const low = terrain.map((_, tile) => {
    const [x, y] = xy(tile);
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++) {
      for (let dx = -3; dx <= 3 && !near; dx++) {
        if (inBounds(x + dx, y + dy) && Math.hypot(dx, dy) <= 3.4 && terrain[tileAt(x + dx, y + dy)] === 'water') near = true;
      }
    }
    return near && hash(`${seed}:${valley.monday}:${tile}:mud`) % 5 !== 0;
  });

  const world: World = {
    seed, valley, terrain, low, landmarks, slope, ferry: null,
    name: `${PREFIX[Math.floor(rand() * PREFIX.length)]}${SUFFIX[Math.floor(rand() * SUFFIX.length)]}`,
  };
  world.ferry = findFerry(world, rand);
  return world;
}

const open = new Uint8Array(AREA);

// A ferry joins two shores where walking round would take far longer.
function findFerry(world: World, rand: () => number): [number, number] | null {
  const grid = costs(world, open, 'clear');
  const board = { grid, slope: null, ferry: null };
  const marks = new Set(world.landmarks.map((mark) => mark.tile));
  const isWater = (tile: number) => world.terrain[tile] === 'water';
  const shore = Array.from({ length: AREA }, (_, tile) => tile).filter((tile) => {
    if (!Number.isFinite(grid[tile]) || world.terrain[tile] === 'ford' || marks.has(tile)) return false;
    const [x, y] = xy(tile);
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inBounds(x + dx, y + dy) && isWater(tileAt(x + dx, y + dy)));
  });
  if (shore.length < 2) return null;
  const sample = shore.filter((_, i) => i % Math.max(1, Math.floor(shore.length / 22)) === 0);
  let best: [number, number] | null = null;
  let bestRatio = 2.4;
  for (const a of sample) {
    const reach = field(board, a).time;
    for (const b of shore) {
      const crow = distance(a, b);
      if (crow < 3 || crow > 8.5) continue;
      const [ax, ay] = xy(a);
      const [bx, by] = xy(b);
      let wet = 0;
      for (let step = 1; step < 10; step++) {
        const tile = tileAt(Math.round(ax + (bx - ax) * step / 10), Math.round(ay + (by - ay) * step / 10));
        if (isWater(tile)) wet++;
      }
      if (wet < 5) continue;
      const ratio = reach[b] / (crow * 91) + rand() * .05;
      if (ratio > bestRatio) {
        bestRatio = ratio;
        best = [a, b];
      }
    }
  }
  return best;
}

export function connected(world: World) {
  const reach = field({ grid: costs(world, open, 'clear'), slope: null, ferry: null }, world.landmarks[0].tile).time;
  return world.landmarks.length === LANDMARKS.length + COTTAGES &&
    world.landmarks.every((mark) => Number.isFinite(reach[mark.tile]));
}

function fingerprint(world: World) {
  const marks = new Set<string>();
  world.terrain.forEach((terrain, tile) => {
    if (terrain === 'water' || terrain === 'ford') marks.add(`${tile}w`);
    else if (terrain === 'rock') marks.add(`${tile}r`);
    else if (terrain === 'woods') marks.add(`${tile}f`);
  });
  for (const mark of world.landmarks) marks.add(`${mark.tile}m`);
  return marks;
}

export function similarity(a: World, b: World) {
  const one = fingerprint(a);
  const two = fingerprint(b);
  let shared = 0;
  for (const value of one) if (two.has(value)) shared++;
  return shared / Math.max(1, one.size + two.size - shared);
}

// Picks this week's valley. Kinds rotate through a per-subreddit order so two
// weeks in a row never share a kind, and each candidate is checked against the
// last 16 valleys so a layout never comes back within about four months.
export function chooseValley(seed: string, date: string, history: readonly Valley[]): Valley {
  const monday = mondayOf(date);
  const order = [...KINDS].sort((a, b) => hash(`${seed}:kind:${a}`) - hash(`${seed}:kind:${b}`));
  const week = weekNumber(monday);
  const previous = history.filter((valley) => valley.monday < monday).slice(-MEMORY_WEEKS).map((valley) => generateWorld(seed, valley));
  let fallback: Valley | undefined;
  for (let salt = 0; salt < 80; salt++) {
    const kind = order[(week + Math.floor(salt / 20)) % order.length];
    const valley: Valley = { monday, salt, kind };
    const world = generateWorld(seed, valley);
    if (!connected(world)) continue;
    fallback ??= valley;
    if (previous.every((old) => similarity(world, old) < MAX_SIMILARITY)) return valley;
  }
  return fallback ?? { monday, salt: 0, kind: 'river' };
}

export const valleyTitle = (world: World) => `${world.name} · ${VALLEY_KINDS[world.valley.kind]}`;
export const shortName = (mark: Landmark) => mark.icon === 'cottage' ? mark.name.replace(/ cottage$/, '') : mark.name;
