import { AREA } from './types';
import { neighbors } from './route';

type Node = [number, number];

class MinHeap {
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

export function shortest(grid: readonly number[], start: number, goal: number,
  penalties?: readonly number[]): { route: number[]; time: number } | undefined {
  if (!Number.isFinite(grid[start]) || !Number.isFinite(grid[goal])) return;
  const best = new Float64Array(AREA).fill(Infinity);
  const parents = new Int16Array(AREA).fill(-1);
  const queue = new MinHeap();
  best[start] = 0;
  queue.push([start, 0]);

  for (let current = queue.pop(); current; current = queue.pop()) {
    const [tile, score] = current;
    if (score !== best[tile]) continue;
    if (tile === goal) {
      const route = [goal];
      for (let previous = parents[goal]; previous >= 0; previous = parents[previous]) route.push(previous);
      return { route: route.reverse(), time: score };
    }
    for (const [next, cost] of neighbors(grid, tile)) {
      const total = score + cost + (penalties?.[next] ?? 0);
      if (total >= best[next]) continue;
      best[next] = total;
      parents[next] = tile;
      queue.push([next, total]);
    }
  }
}
