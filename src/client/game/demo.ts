import { costs } from '../../shared/engine/costs';
import { decodeRoute, encodeRoute, stars, validateRoute } from '../../shared/engine/route';
import { pack, unpack } from '../../shared/engine/snapshot';
import { simulate, syntheticWalks } from '../../shared/engine/simulate';
import { AREA, type Walk } from '../../shared/engine/types';
import { villagers } from '../../shared/engine/villagers';
import type { Ghosts, Today } from '../../shared/protocol';

// ?days=N (1–40) picks how far the simulated village has grown, and ?seed=name
// grows a different village, the way each subreddit's seed does on Reddit.
const params = new URLSearchParams(location.search);
const days = Math.min(40, Math.max(1, Number.parseInt(params.get('days') ?? '', 10) || 12));
const seed = (params.get('seed') ?? '').replace(/[^\w-]/g, '').slice(0, 40) || 'wend-demo';
const { world, archive } = simulate(seed, days, 36);
const edition = archive.at(-1)!;
const savedKey = `wend-demo-walk:${seed}:${days}`;
const staged = syntheticWalks(world, edition, 24);
let walk: Walk | null = null;
try { walk = JSON.parse(localStorage.getItem(savedKey) ?? 'null') as Walk | null; } catch { /* Preview still works. */ }

export const demo = {
  today(): Today {
    return {
      seed: world.seed, edition, currentDay: days, players: Object.keys(staged).length + Number(Boolean(walk)),
      signedIn: true, walk, stats: { streak: walk ? 1 : 0, lastDay: days, total: walk ? 1 : 0, trails: 0, names: 0 },
      naming: null, todayPost: null, closed: false,
    };
  },
  submit(route: number[]) {
    const { start, goal, weather, par } = edition.errand;
    const time = validateRoute(costs(world, unpack(edition.tiers), weather), route, start, goal);
    if (time === undefined) throw new Error('Draw one connected line from start to finish.');
    walk = { route: encodeRoute(route), time, stars: stars(time, par), at: Date.now() };
    try { localStorage.setItem(savedKey, JSON.stringify(walk)); } catch { /* The current page still works. */ }
    return { walk, stats: this.today().stats };
  },
  ghosts(): Ghosts {
    const heat = new Uint8Array(AREA);
    const sample = Object.values(staged);
    for (const entry of sample) {
      for (const tile of decodeRoute(entry.route)?.slice(1, -1) ?? []) {
        heat[tile] = Math.min(255, heat[tile] + Math.round(255 / sample.length));
      }
    }
    const current = walk;
    return {
      people: sample.map(({ route }) => route),
      villagers: villagers(world, unpack(edition.tiers), edition.errand, edition.day).filter((route) => route.length > 1).map(encodeRoute),
      heat: pack(heat), fasterThan: current ? Math.round(100 * sample.filter((value) => value.time > current.time).length / sample.length) : null,
    };
  },
  edition: (day: number) => archive[day - 1],
  forget() {
    walk = null;
    try { localStorage.removeItem(savedKey); } catch { /* The current page still works. */ }
    return { erased: true };
  },
};
