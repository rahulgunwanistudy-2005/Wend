import { field, MinHeap, trace, type Field } from './pathfind';
import { stepCost, type Board } from './route';
import { distance } from './terrain';
import { ROUTE_LIMIT, type Errand } from './types';

export type Task = Pick<Errand, 'start' | 'goal' | 'parcels' | 'rules'>;
// Parcel status: 0 waiting for pickup, 1 carried, 2 delivered.
export type Status = number[];

export interface Stop {
  index: number;
  tile: number;
  at: number;
  wait: number;
  delivered: number[];
  picked: number[];
}

const origin = (task: Task, parcel: number) => task.parcels[parcel].from ?? task.start;

// What happens on arriving at a tile: carried parcels addressed here are handed
// over (waiting for the door to open if need be), then parcels waiting here are
// picked up while there is room.
export function arrive(task: Task, status: Status, tile: number, time: number) {
  const delivered: number[] = [];
  const picked: number[] = [];
  let wait = 0;
  task.parcels.forEach((parcel, i) => {
    if (status[i] !== 1 || parcel.to !== tile) return;
    if (task.rules.hours && parcel.opens) wait = Math.max(wait, parcel.opens - time);
    delivered.push(i);
  });
  for (const i of delivered) status[i] = 2;
  let carried = status.filter((value) => value === 1).length;
  task.parcels.forEach((_, i) => {
    if (status[i] === 0 && origin(task, i) === tile && carried < task.rules.capacity) {
      status[i] = 1;
      carried++;
      picked.push(i);
    }
  });
  return { time: time + Math.max(0, wait), wait: Math.max(0, wait), delivered, picked };
}

export class Runner {
  time = 0;
  tile: number;
  status: Status;
  stops: Stop[] = [];
  // Time of leaving each tile of the route (after any wait there).
  times: number[] = [];
  route: number[];

  constructor(readonly board: Board, readonly task: Task) {
    this.tile = task.start;
    this.route = [task.start];
    this.status = task.parcels.map(() => 0);
    this.land(0);
  }

  private land(index: number) {
    const result = arrive(this.task, this.status, this.tile, this.time);
    if (result.delivered.length || result.picked.length) {
      this.stops.push({ index, tile: this.tile, at: this.time, wait: result.wait, delivered: result.delivered, picked: result.picked });
    }
    this.time = result.time;
    this.times[index] = this.time;
  }

  step(tile: number) {
    const cost = stepCost(this.board, this.tile, tile);
    if (!Number.isFinite(cost)) return false;
    this.time += cost;
    this.tile = tile;
    this.route.push(tile);
    this.land(this.route.length - 1);
    return true;
  }

  get carried() { return this.status.filter((value) => value === 1).length; }
  get delivered() { return this.status.filter((value) => value === 2).length; }
  get done() { return this.status.every((value) => value === 2); }
  get finished() { return this.done && this.tile === this.task.goal; }

  // Tiles where arriving now would change something.
  targets() {
    if (this.done) return [this.task.goal];
    const found = new Set<number>();
    this.task.parcels.forEach((parcel, i) => {
      if (this.status[i] === 1) found.add(parcel.to);
      else if (this.status[i] === 0 && this.carried < this.task.rules.capacity) found.add(origin(this.task, i));
    });
    return [...found];
  }
}

export interface Trip {
  time: number;
  stops: Stop[];
  times: number[];
}

// Scores a route on the server and in the browser alike. A valid route starts at
// A, uses legal steps, delivers every parcel and ends at B.
export function walkRoute(board: Board, task: Task, route: readonly number[]): Trip | undefined {
  if (route.length < 2 || route.length > ROUTE_LIMIT || route[0] !== task.start ||
    !route.every((tile) => Number.isInteger(tile))) return;
  const runner = new Runner(board, task);
  for (const tile of route.slice(1)) if (!runner.step(tile)) return;
  return runner.finished ? { time: runner.time, stops: runner.stops, times: runner.times } : undefined;
}

export class Fields {
  private readonly cache = new Map<number, Field>();
  constructor(readonly board: Board) {}
  from(tile: number) {
    let found = this.cache.get(tile);
    if (!found) {
      found = field(this.board, tile);
      this.cache.set(tile, found);
    }
    return found;
  }
  time(a: number, b: number) { return this.from(a).time[b]; }
  path(a: number, b: number) { return trace(this.from(a), a, b); }
}

export interface Solution {
  par: number;
  order: number[];
  route: number[];
  // True when walking the reconstructed route really scores par. Passing through
  // a stop on the way can trigger it early, so generation keeps only exact days.
  exact: boolean;
}

// Exact best time: a shortest-path search over (position, parcel states). Every
// real route is a sequence of arrivals at these key tiles with legs at least as
// long as the shortest ones, and waits never reward arriving later, so no route
// can beat the time found here.
export function solve(board: Board, task: Task, fields = new Fields(board)): Solution | undefined {
  const keys = [...new Set([task.start, task.goal, ...task.parcels.flatMap((parcel) =>
    parcel.from === null ? [parcel.to] : [parcel.from, parcel.to])])];
  const count = task.parcels.length;
  const span = 3 ** count;
  const encode = (status: Status) => status.reduce((sum, value, i) => sum + value * 3 ** i, 0);
  const decode = (code: number) => Array.from({ length: count }, (_, i) => Math.floor(code / 3 ** i) % 3);
  const best = new Map<number, number>();
  const parent = new Map<number, number>();
  const heap = new MinHeap();
  const startStatus = task.parcels.map(() => 0);
  const startTime = arrive(task, startStatus, task.start, 0).time;
  const first = keys.indexOf(task.start) * span + encode(startStatus);
  best.set(first, startTime);
  heap.push([first, startTime]);
  const finished = (position: number, status: Status) => keys[position] === task.goal && status.every((value) => value === 2);
  let end: number | undefined;
  for (let node = heap.pop(); node; node = heap.pop()) {
    const [state, time] = node;
    if (best.get(state) !== time) continue;
    const position = Math.floor(state / span);
    const code = state % span;
    if (finished(position, decode(code))) {
      end = state;
      break;
    }
    for (let next = 0; next < keys.length; next++) {
      if (next === position) continue;
      const leg = fields.time(keys[position], keys[next]);
      if (!Number.isFinite(leg)) continue;
      const status = decode(code);
      const result = arrive(task, status, keys[next], time + leg);
      const nextCode = encode(status);
      if (nextCode === code && !finished(next, status)) continue;
      const key = next * span + nextCode;
      if (result.time >= (best.get(key) ?? Infinity)) continue;
      best.set(key, result.time);
      parent.set(key, state);
      heap.push([key, result.time]);
    }
  }
  if (end === undefined) return;
  const order: number[] = [];
  for (let state: number | undefined = end; state !== undefined; state = parent.get(state)) order.push(keys[Math.floor(state / span)]);
  order.reverse();
  const route = [task.start];
  for (let i = 1; i < order.length; i++) route.push(...(fields.path(order[i - 1], order[i]) ?? []).slice(1));
  const par = best.get(end)!;
  return { par, order, route, exact: walkRoute(board, task, route)?.time === par };
}

type Chooser = (runner: Runner, targets: number[]) => number;

// Plays the errand with a simple habit: pick the next stop with `choose`, then
// walk there along `paths`. Returns the real time of the resulting route.
export function habit(board: Board, task: Task, choose: Chooser, paths: Fields) {
  const runner = new Runner(board, task);
  for (let guard = 0; guard < 40 && !runner.finished; guard++) {
    const target = choose(runner, runner.targets());
    const path = paths.path(runner.tile, target);
    if (!path) return { time: Infinity, route: runner.route };
    for (const tile of path.slice(1)) if (!runner.step(tile)) return { time: Infinity, route: runner.route };
  }
  return { time: runner.finished ? runner.time : Infinity, route: runner.route };
}

export interface Habits {
  board: Fields;
  flat: Fields;
  roads: Fields;
}

export function habitFields(board: Board, fields = new Fields(board)): Habits {
  const flatGrid = board.grid.map((cost) => Number.isFinite(cost) ? 100 : Infinity);
  // Someone who keeps to worn ground: anything slower than a path counts double.
  const roadGrid = board.grid.map((cost) => cost <= 70 ? cost : cost * 2);
  return {
    board: fields,
    flat: new Fields({ grid: flatGrid, slope: null, ferry: null }),
    roads: new Fields({ grid: roadGrid, slope: null, ferry: null }),
  };
}

const nearestBy = (measure: (from: number, to: number) => number): Chooser => (runner, targets) =>
  targets.reduce((a, b) => measure(runner.tile, b) < measure(runner.tile, a) ? b : a);

// How people play without a real insight: choose the order by eye and draw
// legs by eye (fewest tiles), go to the closest stop by eye, or keep to worn
// roads. `careful` is the strong habit of always walking to the stop that is
// quickest to reach next, along the best path; beating it needs a better order.
export function habits(board: Board, task: Task, fields: Habits) {
  const results = {
    eye: Infinity,
    straight: habit(board, task, nearestBy(distance), fields.flat).time,
    roads: habit(board, task, nearestBy((a, b) => fields.roads.time(a, b)), fields.roads).time,
    careful: habit(board, task, nearestBy((a, b) => fields.board.time(a, b)), fields.board).time,
  };
  const sketch = solve(fields.flat.board, task, fields.flat);
  if (sketch) {
    let cursor = 1;
    results.eye = habit(board, task, (runner, targets) => {
      while (cursor < sketch.order.length && !targets.includes(sketch.order[cursor])) cursor++;
      return cursor < sketch.order.length ? sketch.order[cursor++] : nearestBy(distance)(runner, targets);
    }, fields.flat).time;
  }
  return results;
}
