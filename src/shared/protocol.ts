import type { Edition, Stats, Walk, World } from './engine/types';

export interface Today {
  seed: string;
  edition: Edition;
  // Today's valley exactly as the server scores it, so no device has to regenerate it.
  world: World;
  currentDay: number;
  players: number;
  // Fastest time recorded today, so the feed can show a time to beat.
  leader: number | null;
  signedIn: boolean;
  walk: Walk | null;
  stats: Stats;
  naming: string | null;
  todayPost: string | null;
  closed: boolean;
  // Which round this is: the community's own, or the one all of Reddit shares.
  round?: 'local' | 'reddit';
}

export interface RedditRound {
  available: boolean;
  day?: number;
  players?: number;
}

export interface Leader {
  name: string;
  time: number;
  stars: number;
  points?: number;
  days?: number;
  you?: boolean;
}

export interface Ghosts {
  people: string[];
  villagers: string[];
  heat: string;
  fasterThan: number | null;
  best: string;
  par: number;
  leader: string | null;
  leaders: Leader[];
  rank: number | null;
  walkers: number;
  weekly: Leader[];
}

export interface Attempt {
  // The player's best run so far, including this one.
  walk: Walk;
  stats: Stats;
  // This run's own time and stars, and whether it set a new best.
  time: number;
  stars: number;
  improved: boolean;
}
