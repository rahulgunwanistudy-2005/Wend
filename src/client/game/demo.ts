import { boardFor } from '../../shared/engine/costs';
import { walkRoute } from '../../shared/engine/delivery';
import { decodeRoute, encodeRoute, stars } from '../../shared/engine/route';
import { pack, unpack } from '../../shared/engine/snapshot';
import { simulate, syntheticWalks } from '../../shared/engine/simulate';
import { generateWorld } from '../../shared/engine/terrain';
import { AREA, type Edition, type Walk } from '../../shared/engine/types';
import { villagers } from '../../shared/engine/villagers';
import type { Ghosts, Leader, Today } from '../../shared/protocol';

// ?days=N (1–40) picks how far the simulated history runs, and ?seed=name
// grows different valleys, the way each subreddit's seed does on Reddit.
const params = new URLSearchParams(location.search);
const days = Math.min(40, Math.max(1, Number.parseInt(params.get('days') ?? '', 10) || 18));
const seed = (params.get('seed') ?? '').replace(/[^\w-]/g, '').slice(0, 40) || 'wend-demo';
const { archive } = simulate(seed, days, 24);
const edition = archive.at(-1)!;
const world = generateWorld(seed, edition.valley);
const savedKey = `wend-demo-round:v2:${seed}:${days}`;
const staged = syntheticWalks(seed, edition, 24);
const label = (index: number) => `Simulated walker ${String(index + 1).padStart(2, '0')}`;
let walk: Walk | null = null;
const scoreboard = boardFor(world, unpack(edition.tiers), edition.errand.weather, edition.errand.rules);
try {
  walk = JSON.parse(localStorage.getItem(savedKey) ?? 'null') as Walk | null;
  // A saved walk from an older build is dropped unless it still scores the same.
  if (walk && walkRoute(scoreboard, edition.errand, decodeRoute(walk.route) ?? [])?.time !== walk.time) walk = null;
} catch { /* Preview still works. */ }

const hide = (value: Edition, reveal: boolean): Edition =>
  reveal ? value : { ...value, errand: { ...value.errand, par: 0, best: '', insight: 0 } };
const points = (time: number, par: number) => Math.round(100 * par / Math.max(par, time));

export const demo = {
  today(): Today {
    const times = Object.values(staged).map((entry) => entry.time);
    return {
      seed, edition: hide(edition, Boolean(walk)), world, currentDay: days, players: times.length + Number(Boolean(walk)),
      leader: Math.min(...times, walk?.time ?? Infinity),
      signedIn: true, walk,
      stats: { streak: walk ? 1 : 0, lastDay: days, total: walk ? 1 : 0, trails: 0, names: 0, perfects: Number(walk?.time === edition.errand.par) },
      naming: null, todayPost: null, closed: false,
    };
  },
  submit(route: number[]) {
    const { errand } = edition;
    const trip = walkRoute(scoreboard, errand, route);
    if (!trip) throw new Error('Deliver every parcel, then finish at B, with one connected line.');
    walk = { route: encodeRoute(route), time: trip.time, stars: stars(trip.time, errand.par), at: Date.now() };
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
    const { par, best } = edition.errand;
    const entries = sample.map((entry, i) => ({ ...entry, name: label(i), you: false }));
    if (current) entries.push({ ...current, name: 'You', you: true });
    entries.sort((a, b) => a.time - b.time || a.at - b.at);
    // The week so far: earlier days of this valley use their own simulated walkers.
    const week = archive.filter((day) => day.valley.monday === edition.valley.monday);
    const totals = new Map<string, Leader>();
    for (const day of week) {
      const walks = day === edition ? staged : syntheticWalks(seed, day, 24);
      Object.values(walks).forEach((entry, i) => {
        const row = totals.get(label(i)) ?? { name: label(i), time: 0, stars: 0, points: 0, days: 0 };
        row.points! += points(entry.time, day.errand.par);
        row.stars += entry.stars;
        row.days! += 1;
        totals.set(label(i), row);
      });
    }
    if (current) totals.set('You', { name: 'You', time: current.time, stars: current.stars, points: points(current.time, par), days: 1, you: true });
    return {
      people: sample.map(({ route }) => route),
      villagers: villagers(world, unpack(edition.tiers), edition.errand, edition.day).filter((route) => route.length > 1).map(encodeRoute),
      heat: pack(heat),
      fasterThan: current ? Math.round(100 * sample.filter((value) => value.time > current.time).length / sample.length) : null,
      best, par, leader: entries[0]?.route ?? null,
      leaders: entries.slice(0, 10).map(({ name, time, you }) => ({ name, time, stars: stars(time, par), you })),
      rank: current ? entries.findIndex((entry) => entry.you) + 1 : null,
      walkers: entries.length,
      weekly: [...totals.values()].sort((a, b) => b.points! - a.points!).slice(0, 10),
    };
  },
  edition: (day: number) => hide(archive[day - 1], day !== days || Boolean(walk)),
  forget() {
    walk = null;
    try { localStorage.removeItem(savedKey); } catch { /* The current page still works. */ }
    return { erased: true };
  },
};
