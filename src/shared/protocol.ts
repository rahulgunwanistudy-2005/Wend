import type { Edition, Stats, Walk } from './engine/types';

export interface Today {
  seed: string;
  edition: Edition;
  currentDay: number;
  players: number;
  signedIn: boolean;
  walk: Walk | null;
  stats: Stats;
  naming: string | null;
  todayPost: string | null;
  closed: boolean;
}

export interface Ghosts {
  people: string[];
  villagers: string[];
  heat: string;
  fasterThan: number | null;
}
