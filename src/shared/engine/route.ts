import { AREA, TILE_COUNT_LIMIT, inBounds, tileAt, xy } from './types';

const directions = [
  [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
];

export function stepCost(grid: readonly number[], from: number, to: number): number {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 ||
    from >= AREA || to >= AREA || !Number.isFinite(grid[from]) || !Number.isFinite(grid[to])) return Infinity;
  const [x, y] = xy(from);
  const [endX, endY] = xy(to);
  const dx = Math.abs(endX - x);
  const dy = Math.abs(endY - y);
  if (dx > 1 || dy > 1 || dx + dy === 0) return Infinity;
  if (dx + dy === 1) return grid[to];
  if (!Number.isFinite(grid[tileAt(endX, y)]) || !Number.isFinite(grid[tileAt(x, endY)])) return Infinity;
  return Math.round(grid[to] * 1.4142135623730951);
}

export function neighbors(grid: readonly number[], from: number): [number, number][] {
  const [x, y] = xy(from);
  const result: [number, number][] = [];
  for (const [dx, dy] of directions) {
    if (!inBounds(x + dx, y + dy)) continue;
    const next = tileAt(x + dx, y + dy);
    const cost = stepCost(grid, from, next);
    if (Number.isFinite(cost)) result.push([next, cost]);
  }
  return result;
}

export function encodeRoute(route: readonly number[]): string {
  if (!route.length) return '';
  let encoded = route[0].toString(36).padStart(2, '0');
  for (let i = 1; i < route.length; i++) {
    const [x, y] = xy(route[i - 1]);
    const [endX, endY] = xy(route[i]);
    const digit = directions.findIndex(([dx, dy]) => x + dx === endX && y + dy === endY);
    if (digit < 0) throw new Error('Route has a gap');
    encoded += digit;
  }
  return encoded;
}

export function decodeRoute(encoded: string): number[] | undefined {
  if (encoded.length > TILE_COUNT_LIMIT + 1 || !/^[0-9a-z]{2}[0-7]*$/.test(encoded)) return;
  const first = Number.parseInt(encoded.slice(0, 2), 36);
  if (first >= AREA) return;
  const route = [first];
  for (const digit of encoded.slice(2)) {
    const [x, y] = xy(route[route.length - 1]);
    const [dx, dy] = directions[Number(digit)];
    if (!inBounds(x + dx, y + dy)) return;
    route.push(tileAt(x + dx, y + dy));
  }
  return route;
}

export function routeTime(grid: readonly number[], route: readonly number[]): number {
  let result = 0;
  for (let i = 1; i < route.length; i++) result += stepCost(grid, route[i - 1], route[i]);
  return result;
}

export function validateRoute(grid: readonly number[], route: readonly number[], start: number, goal: number): number | undefined {
  if (route.length < 2 || route.length > TILE_COUNT_LIMIT ||
      route[0] !== start || route[route.length - 1] !== goal || new Set(route).size !== route.length) return;
  const time = routeTime(grid, route);
  return Number.isFinite(time) ? time : undefined;
}

export function stars(time: number, par: number): number {
  if (!Number.isFinite(time) || time <= 0) return 0;
  if (time * 100 <= par * 105) return 3;
  if (time * 100 <= par * 120) return 2;
  return 1;
}
