import { AREA } from './types';
import { neighbors, type Board } from './route';

type Node = [number, number];

export class MinHeap {
  private readonly nodes: Node[] = [];

  push(node: Node) {
    let child = this.nodes.length;
    this.nodes.push(node);
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      if (this.nodes[parent][1] <= node[1]) break;
      this.nodes[child] = this.nodes[parent];
      child = parent;
    }
    this.nodes[child] = node;
  }

  pop(): Node | undefined {
    const first = this.nodes[0];
    const last = this.nodes.pop();
    if (!last || !this.nodes.length) return first;
    let parent = 0;
    while (2 * parent + 1 < this.nodes.length) {
      let child = 2 * parent + 1;
      if (this.nodes[child + 1]?.[1] < this.nodes[child][1]) child++;
      if (last[1] <= this.nodes[child][1]) break;
      this.nodes[parent] = this.nodes[child];
      parent = child;
    }
    this.nodes[parent] = last;
    return first;
  }
}

export interface Field {
  time: Float64Array;
  parents: Int16Array;
}

// Every tile's best time from `start`, with parents to rebuild the route.
export function field(board: Board, start: number, penalties?: readonly number[], stop?: number): Field {
  const time = new Float64Array(AREA).fill(Infinity);
  const parents = new Int16Array(AREA).fill(-1);
  if (!Number.isFinite(board.grid[start])) return { time, parents };
  const queue = new MinHeap();
  time[start] = 0;
  queue.push([start, 0]);
  for (let current = queue.pop(); current; current = queue.pop()) {
    const [tile, score] = current;
    if (score !== time[tile]) continue;
    if (tile === stop) break;
    for (const [next, cost] of neighbors(board, tile)) {
      const total = score + cost + (penalties?.[next] ?? 0);
      if (total >= time[next]) continue;
      time[next] = total;
      parents[next] = tile;
      queue.push([next, total]);
    }
  }
  return { time, parents };
}

export function trace(found: Field, start: number, goal: number): number[] | undefined {
  if (!Number.isFinite(found.time[goal])) return;
  const route = [goal];
  for (let previous = found.parents[goal]; previous >= 0 && route.length <= AREA; previous = found.parents[previous]) {
    route.push(previous);
    if (previous === start) break;
  }
  return route.at(-1) === start ? route.reverse() : undefined;
}

export function shortest(board: Board, start: number, goal: number,
  penalties?: readonly number[]): { route: number[]; time: number } | undefined {
  const found = field(board, start, penalties, goal);
  const route = trace(found, start, goal);
  return route && { route, time: found.time[goal] };
}
