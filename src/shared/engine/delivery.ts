import { field, MinHeap, trace, type Field } from './pathfind';
import { ROPE, SWIFT, modeBoard, stepCost, type Board } from './route';
import { distance } from './terrain';
import { ROUTE_LIMIT, type Errand, type Power } from './types';

export type Task = Pick<Errand, 'start' | 'goal' | 'parcels' | 'rules' | 'powers'>;
// The clock takes ten seconds off the final time.
export const CLOCK_BONUS = 1000;
const modeOf = (power: Power) => power.kind === 'swift' ? SWIFT : power.kind === 'rope' ? ROPE : 0;
// Parcel status: 0 waiting for pickup, 1 carried, 2 delivered.
export type Status = number[];

export interface Stop {
  index: number;
  tile: number;
  at: number;
  wait: number;
  delivered: number[];
  picked: number[];
  // Index into the errand's powers when one was taken here.
  power?: number;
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
  // Clock time: what opening hours are measured against.
  time = 0;
  tile: number;
  status: Status;
  stops: Stop[] = [];
  // Time of leaving each tile of the route (after any wait there).
  times: number[] = [];
  route: number[];
  // Powers taken so far, the movement mode they grant, and the clock's bonus.
  taken: boolean[];
  mode = 0;
  bonus = 0;

  constructor(readonly board: Board, readonly task: Task) {
    this.tile = task.start;
    this.route = [task.start];
    this.status = task.parcels.map(() => 0);
    this.taken = (task.powers ?? []).map(() => false);
    this.land(0);
  }

  private land(index: number) {
    const result = arrive(this.task, this.status, this.tile, this.time);
    const power = (this.task.powers ?? []).findIndex((entry, i) => entry.tile === this.tile && !this.taken[i]);
    if (power >= 0) {
      const entry = this.task.powers![power];
      this.taken[power] = true;
      this.mode |= modeOf(entry);
      if (entry.kind === 'clock') this.bonus += CLOCK_BONUS;
    }
    if (result.delivered.length || result.picked.length || power >= 0) {
      this.stops.push({
        index, tile: this.tile, at: this.time, wait: result.wait, delivered: result.delivered, picked: result.picked,
        ...power >= 0 ? { power } : {},
      });
    }
    this.time = result.time;
    this.times[index] = this.time;
  }

  // The board as this walker moves on it now.
  get ground() { return modeBoard(this.board, this.mode); }

  step(tile: number) {
    const cost = stepCost(this.ground, this.tile, tile);
    if (!Number.isFinite(cost)) return false;
    this.time += cost;
    this.tile = tile;
    this.route.push(tile);
    this.land(this.route.length - 1);
    return true;
  }

  // The time that counts: the clock, less any bonus.
  get score() { return Math.max(0, this.time - this.bonus); }
  get carried() { return this.status.filter((value) => value === 1).length; }
  get delivered() { return this.status.filter((value) => value === 2).length; }
  get done() { return this.status.every((value) => value === 2); }
  get finished() { return this.done && this.tile === this.task.goal; }
  // Powers still lying on the map.
  get powersLeft() { return (this.task.powers ?? []).filter((_, i) => !this.taken[i]).map((power) => power.tile); }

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
  // The score: clock time less any bonus.
  time: number;
  clock: number;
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
  return runner.finished ? { time: runner.score, clock: runner.time, stops: runner.stops, times: runner.times } : undefined;
}

export class Fields {
  private readonly cache = new Map<number, Field>();
  private readonly modes: Fields[] = [];
  constructor(readonly board: Board) {}
  // The same distances for a walker holding powers (horse, rope).
  inMode(mode: number): Fields {
    if (!mode) return this;
    return this.modes[mode] ??= new Fields(modeBoard(this.board, mode));
  }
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

// Exact best score: a shortest-path search over (position, parcel states, powers
// taken). Every real route is a sequence of arrivals at these key tiles, each
// leg walked in one movement mode and at least as long as the shortest leg in
// that mode. Powers only ever make later legs cheaper and waits never reward
// arriving later, so no route can beat the score found here.
export function solve(board: Board, task: Task, fields = new Fields(board)): Solution | undefined {
  const powers = task.powers ?? [];
  const keys = [...new Set([task.start, task.goal, ...task.parcels.flatMap((parcel) =>
    parcel.from === null ? [parcel.to] : [parcel.from, parcel.to]), ...powers.map((power) => power.tile)])];
  const powerAt = keys.map((tile) => powers.findIndex((power) => power.tile === tile));
  const count = task.parcels.length;
  const span = 3 ** count;
  const sets = 1 << powers.length;
  const encode = (status: Status) => status.reduce((sum, value, i) => sum + value * 3 ** i, 0);
  const decode = (code: number) => Array.from({ length: count }, (_, i) => Math.floor(code / 3 ** i) % 3);
  // What arriving at each key does to each parcel state: the next state, and
  // the time the last door opens (arriving earlier means waiting until then).
  const nextCode = new Int32Array(span * keys.length);
  const opensAt = new Float64Array(span * keys.length);
  for (let code = 0; code < span; code++) {
    for (let key = 0; key < keys.length; key++) {
      const status = decode(code);
      opensAt[code * keys.length + key] = arrive(task, status, keys[key], 0).time;
      nextCode[code * keys.length + key] = encode(status);
    }
  }
  const done = span - 1;
  const goal = keys.indexOf(task.goal);
  const modes = Array.from({ length: sets }, (_, set) => powers.reduce((mode, power, i) => set & (1 << i) ? mode | modeOf(power) : mode, 0));
  const bonuses = Array.from({ length: sets }, (_, set) =>
    powers.reduce((sum, power, i) => sum + (set & (1 << i) && power.kind === 'clock' ? CLOCK_BONUS : 0), 0));
  const most = Math.max(0, ...bonuses);
  const ways = (mode: number) => fields.inMode(mode);
  const legTimes = (mode: number) => {
    const fieldsFor = ways(mode);
    return keys.map((from) => keys.map((to) => fieldsFor.time(from, to)));
  };
  const legsByMode: number[][][] = [];
  const total = keys.length * span * sets;
  const best = new Float64Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const heap = new MinHeap();
  const pack = (position: number, code: number, set: number) => (position * span + code) * sets + set;
  const startCode = nextCode[keys.indexOf(task.start)];
  const startTime = Math.max(0, opensAt[keys.indexOf(task.start)]);
  const first = pack(keys.indexOf(task.start), startCode, 0);
  best[first] = startTime;
  heap.push([first, startTime]);
  let end = -1;
  let endScore = Infinity;
  for (let node = heap.pop(); node; node = heap.pop()) {
    const [state, time] = node;
    if (best[state] !== time) continue;
    if (time - most >= endScore) break;
    const set = state % sets;
    const code = Math.floor(state / sets) % span;
    const position = Math.floor(state / sets / span);
    if (position === goal && code === done) {
      const score = Math.max(0, time - bonuses[set]);
      if (score < endScore) {
        endScore = score;
        end = state;
      }
      continue;
    }
    const legs = (legsByMode[modes[set]] ??= legTimes(modes[set]))[position];
    for (let next = 0; next < keys.length; next++) {
      if (next === position) continue;
      const leg = legs[next];
      if (!Number.isFinite(leg)) continue;
      const entry = code * keys.length + next;
      const after = nextCode[entry];
      const power = powerAt[next];
      const nextSet = power >= 0 ? set | (1 << power) : set;
      if (after === code && nextSet === set && !(next === goal && after === done)) continue;
      const arrival = Math.max(time + leg, opensAt[entry]);
      const key = pack(next, after, nextSet);
      if (arrival >= best[key]) continue;
      best[key] = arrival;
      parent[key] = state;
      heap.push([key, arrival]);
    }
  }
  if (end < 0) return;
  const chain: number[] = [];
  for (let state = end; state >= 0; state = parent[state]) chain.push(state);
  chain.reverse();
  const where = (state: number) => keys[Math.floor(state / sets / span)];
  const order = chain.map(where);
  const route = [task.start];
  for (let i = 1; i < chain.length; i++) {
    route.push(...(ways(modes[chain[i - 1] % sets]).path(where(chain[i - 1]), where(chain[i])) ?? []).slice(1));
  }
  return { par: endScore, order, route, exact: walkRoute(board, task, route)?.time === endScore };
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
  return { time: runner.finished ? runner.score : Infinity, route: runner.route };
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
    // Someone who grabs every power first, nearest first, then delivers nearest first.
    collector: habit(board, task, (runner, targets) => {
      const left = runner.powersLeft;
      return nearestBy((a, b) => fields.board.time(a, b))(runner, left.length ? left : targets);
    }, fields.board).time,
  };
  const sketch = solve(fields.flat.board, { ...task, powers: [] }, fields.flat);
  if (sketch) {
    let cursor = 1;
    results.eye = habit(board, task, (runner, targets) => {
      while (cursor < sketch.order.length && !targets.includes(sketch.order[cursor])) cursor++;
      return cursor < sketch.order.length ? sketch.order[cursor++] : nearestBy(distance)(runner, targets);
    }, fields.flat).time;
  }
  return results;
}
