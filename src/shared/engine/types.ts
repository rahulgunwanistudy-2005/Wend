export const WIDTH = 28;
export const HEIGHT = 24;
export const AREA = WIDTH * HEIGHT;

export type Terrain = 'grass' | 'meadow' | 'woods' | 'water' | 'ford' | 'rock';
export type Weather = 'clear' | 'rain' | 'snow';
export type Tier = 0 | 1 | 2 | 3;
export type ValleyKind = 'river' | 'twin-rivers' | 'lake' | 'ridges' | 'marsh' | 'forest' | 'oxbow';

export interface Landmark {
  name: string;
  tile: number;
  icon: 'gate' | 'well' | 'mill' | 'bakery' | 'orchard' | 'pond' | 'chapel' | 'cottage';
}

// One valley per calendar week. `salt` is the generator attempt that passed the
// no-repeat check, so every client rebuilds exactly the same land.
export interface Valley {
  monday: string;
  salt: number;
  kind: ValleyKind;
}

export interface World {
  seed: string;
  valley: Valley;
  name: string;
  terrain: Terrain[];
  low: boolean[];
  landmarks: Landmark[];
  // Downhill direction per tile (index into the eight route directions), or -1.
  slope: number[];
  // Two jetties on opposite shores, or null when this valley has no ferry.
  ferry: [number, number] | null;
}

export interface Parcel {
  item: string;
  // Pickup tile, or null for parcels loaded at the start (the depot).
  from: number | null;
  to: number;
  // Centiseconds after setting out when the recipient opens their door.
  opens?: number;
}

// Spare cottages hold a power for the day. Walking onto one takes it:
// the clock takes 10s off your final time, the horse makes every later step
// faster, and the rope lets you wade water and climb rock.
export type PowerKind = 'clock' | 'swift' | 'rope';
export interface Power {
  kind: PowerKind;
  tile: number;
}

export interface Rules {
  pickups: boolean;
  ferry: boolean;
  slopes: boolean;
  hours: boolean;
  capacity: number;
}

export interface Errand {
  start: number;
  goal: number;
  parcels: Parcel[];
  rules: Rules;
  // Older editions have none.
  powers?: Power[];
  // The round generator that built this errand (see ENGINE in errand.ts).
  engine?: number;
  weather: Weather;
  // Hidden from players until they have walked: the exact best time and route.
  par: number;
  best: string;
  // How much faster the best route is than the strongest simple strategy.
  insight: number;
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
  weekday: number;
  valley: Valley;
  tiers: string;
  errand: Errand;
  lanes: Lane[];
  villageStreak: number;
}

// A player's best run of the day. Runs lock in as soon as they finish; a
// faster one replaces it.
export interface Walk {
  route: string;
  time: number;
  stars: number;
  // When this best time was first set. Ties go to whoever set it first.
  at: number;
  name?: string;
  tries?: number;
}

export interface Stats {
  streak: number;
  lastDay: number;
  total: number;
  trails: number;
  names: number;
  pathfinders?: number;
  perfects?: number;
}

export const ROUTE_LIMIT = AREA * 4;
export const xy = (index: number): [number, number] => [index % WIDTH, Math.floor(index / WIDTH)];
export const tileAt = (x: number, y: number) => y * WIDTH + x;
export const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT;
