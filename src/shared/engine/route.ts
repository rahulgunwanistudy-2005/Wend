import { AREA, ROUTE_LIMIT, inBounds, tileAt, xy } from './types';

// N, NE, E, SE, S, SW, W, NW. Slopes store their downhill direction as an index here.
export const directions = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
] as const;

// A ferry crossing takes the same time whatever the weather.
export const FERRY_TIME = 260;
// Moving with the slope, a quarter turn off it, across it, against it.
const slopeFactor = [.5, .75, 1, 1.35, 1.7];

export interface Board {
  grid: readonly number[];
  slope: readonly number[] | null;
  ferry: readonly [number, number] | null;
  // The same ground for someone holding the rope: water and rock can be crossed.
  rope?: readonly number[];
}

// Movement modes granted by powers. Each mode is a full board of its own.
export const SWIFT = 1;
export const ROPE = 2;
export const SWIFT_FACTOR = .6;
const modes = new WeakMap<Board, Board[]>();

export function modeBoard(board: Board, mode: number): Board {
  if (!mode) return board;
  let list = modes.get(board);
  if (!list) {
    list = [];
    modes.set(board, list);
  }
  let found = list[mode];
  if (!found) {
    const ground = mode & ROPE && board.rope ? board.rope : board.grid;
    const grid = mode & SWIFT ? ground.map((cost) => Number.isFinite(cost) ? Math.round(cost * SWIFT_FACTOR) : cost) : ground;
    found = { grid, slope: board.slope, ferry: board.ferry };
    list[mode] = found;
  }
  return found;
}

const valid = (tile: number) => Number.isInteger(tile) && tile >= 0 && tile < AREA;

export function directionOf(from: number, to: number) {
  const [x, y] = xy(from);
  const [endX, endY] = xy(to);
  return directions.findIndex(([dx, dy]) => x + dx === endX && y + dy === endY);
}

export function isFerry(board: Board, from: number, to: number) {
  const ferry = board.ferry;
  return Boolean(ferry && (ferry[0] === from && ferry[1] === to || ferry[1] === from && ferry[0] === to));
}

export function stepCost(board: Board, from: number, to: number): number {
  const { grid } = board;
  if (!valid(from) || !valid(to) || !Number.isFinite(grid[from]) || !Number.isFinite(grid[to])) return Infinity;
  if (isFerry(board, from, to)) return FERRY_TIME;
  const [x, y] = xy(from);
  const [endX, endY] = xy(to);
  const dx = Math.abs(endX - x);
  const dy = Math.abs(endY - y);
  if (dx > 1 || dy > 1 || dx + dy === 0) return Infinity;
  let cost = grid[to];
  if (dx + dy === 2) {
    if (!Number.isFinite(grid[tileAt(endX, y)]) || !Number.isFinite(grid[tileAt(x, endY)])) return Infinity;
    cost *= Math.SQRT2;
  }
  const downhill = board.slope?.[to] ?? -1;
  if (downhill >= 0) {
    const turn = Math.abs(directionOf(from, to) - downhill);
    cost *= slopeFactor[Math.min(turn, 8 - turn)];
  }
  return Math.round(cost);
}

export function neighbors(board: Board, from: number): [number, number][] {
  const [x, y] = xy(from);
  const result: [number, number][] = [];
  for (const [dx, dy] of directions) {
    if (!inBounds(x + dx, y + dy)) continue;
    const next = tileAt(x + dx, y + dy);
    const cost = stepCost(board, from, next);
    if (Number.isFinite(cost)) result.push([next, cost]);
  }
  const ferry = board.ferry;
  if (ferry && (from === ferry[0] || from === ferry[1])) {
    const other = from === ferry[0] ? ferry[1] : ferry[0];
    const cost = stepCost(board, from, other);
    if (Number.isFinite(cost)) result.push([other, cost]);
  }
  return result;
}

// Two base-36 characters for the first tile, then one digit per step. A ferry
// crossing is written as 8 followed by the landing tile.
export function encodeRoute(route: readonly number[]): string {
  if (!route.length) return '';
  const tile = (value: number) => value.toString(36).padStart(2, '0');
  let encoded = tile(route[0]);
  for (let i = 1; i < route.length; i++) {
    const digit = directionOf(route[i - 1], route[i]);
    if (digit >= 0) encoded += digit;
    else encoded += `8${tile(route[i])}`;
  }
  return encoded;
}

export function decodeRoute(encoded: string): number[] | undefined {
  if (encoded.length > ROUTE_LIMIT * 3 || !/^[0-9a-z]{2}([0-7]|8[0-9a-z]{2})*$/.test(encoded)) return;
  const first = Number.parseInt(encoded.slice(0, 2), 36);
  if (first >= AREA) return;
  const route = [first];
  for (let i = 2; i < encoded.length; i++) {
    if (encoded[i] === '8') {
      const landing = Number.parseInt(encoded.slice(i + 1, i + 3), 36);
      if (landing >= AREA) return;
      route.push(landing);
      i += 2;
      continue;
    }
    const [x, y] = xy(route[route.length - 1]);
    const [dx, dy] = directions[Number(encoded[i])];
    if (!inBounds(x + dx, y + dy)) return;
    route.push(tileAt(x + dx, y + dy));
  }
  return route.length > ROUTE_LIMIT ? undefined : route;
}

export function routeTime(board: Board, route: readonly number[]): number {
  let result = 0;
  for (let i = 1; i < route.length; i++) result += stepCost(board, route[i - 1], route[i]);
  return result;
}

// Par is the exact best time. Three stars only for matching it; two within 5%.
export function stars(time: number, par: number): number {
  if (!Number.isFinite(time) || time <= 0) return 0;
  if (time <= par) return 3;
  if (time * 100 <= par * 105) return 2;
  return 1;
}
