export const WIDTH = 28;
export const HEIGHT = 24;
export const AREA = WIDTH * HEIGHT;

export type Terrain = 'grass' | 'meadow' | 'woods' | 'water' | 'ford' | 'rock';
export type Weather = 'clear' | 'rain' | 'snow';
export type Tier = 0 | 1 | 2 | 3;

export interface Landmark {
  name: string;
  tile: number;
  icon: 'gate' | 'well' | 'mill' | 'bakery' | 'orchard' | 'pond' | 'chapel';
}

export interface World {
  seed: string;
  terrain: Terrain[];
  low: boolean[];
  landmarks: Landmark[];
}

export interface Errand {
  start: number;
  goal: number;
  par: number;
  weather: Weather;
}

export interface Lane {
  id: string;
  tiles: number[];
  anchor: number;
  from: string;
  to: string;
  formed: number;
  name?: string;
}

export interface Edition {
  day: number;
  date: string;
  tiers: string;
  errand: Errand;
  lanes: Lane[];
  villageStreak: number;
}

export interface Walk {
  route: string;
  time: number;
  stars: number;
  at: number;
}

export interface Stats {
  streak: number;
  lastDay: number;
  total: number;
  trails: number;
  names: number;
}

export const TILE_COUNT_LIMIT = AREA;
export const xy = (index: number): [number, number] => [index % WIDTH, Math.floor(index / WIDTH)];
export const tileAt = (x: number, y: number) => y * WIDTH + x;
export const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
