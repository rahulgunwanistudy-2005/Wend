import { distance } from './terrain';
import { AREA, inBounds, tileAt, xy, type Lane, type World } from './types';

function components(tiers: ArrayLike<number>): number[][] {
  const found: number[][] = [];
  const seen = new Set<number>();
  for (let i = 0; i < AREA; i++) {
    if (tiers[i] < 2 || seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    for (const tile of group) {
      const [x, y] = xy(tile);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy)) continue;
          const next = tileAt(x + dx, y + dy);
          if (tiers[next] < 2 || seen.has(next)) continue;
          seen.add(next);
          group.push(next);
        }
      }
    }
    if (group.filter((tile) => tiers[tile] === 2).length >= 5) found.push(group);
  }
  return found;
}

export function detectLanes(world: World, tiers: ArrayLike<number>, previous: Lane[], day: number): Lane[] {
  const existing = new Set<string>();
  const nearest = (tile: number) => [...world.landmarks].sort((a, b) =>
    distance(a.tile, tile) - distance(b.tile, tile));
  return components(tiers).map((tiles) => {
    const active = new Set(tiles);
    const matches = previous.filter((lane) => !existing.has(lane.id)).map((lane) => ({
      lane, count: lane.tiles.filter((tile) => active.has(tile)).length,
    })).sort((a, b) => b.count - a.count);
    const reused = matches.find(({ lane, count }) => count >= Math.min(3, Math.ceil(lane.tiles.length / 2)))?.lane;
    if (reused) existing.add(reused.id);

    const furthest = (origin: number) => tiles.reduce((a, b) => distance(origin, a) >= distance(origin, b) ? a : b);
    const head = furthest(tiles[0]);
    const tail = furthest(head);
    const [hx, hy] = xy(head);
    const [tx, ty] = xy(tail);
    const midpoint = tileAt(Math.round((hx + tx) / 2), Math.round((hy + ty) / 2));
    const anchor = tiles.reduce((a, b) => distance(midpoint, a) <= distance(midpoint, b) ? a : b);
    if (reused) return { ...reused, tiles, anchor };
    const from = nearest(head)[0].name;
    const to = nearest(tail).find((mark) => mark.name !== from)!.name;
    return { id: `${day}-${Math.min(...tiles)}`, tiles, anchor, from, to, formed: day };
  });
}
