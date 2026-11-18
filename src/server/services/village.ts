import { costs } from '../../shared/engine/costs';
import { decodeRoute, encodeRoute, stars, validateRoute } from '../../shared/engine/route';
import { hash } from '../../shared/engine/rng';
import { pack, unpack } from '../../shared/engine/snapshot';
import { generateWorld } from '../../shared/engine/terrain';
import { AREA, type Edition, type Lane, type Stats, type Walk } from '../../shared/engine/types';
import { advanceVillage, foundingDay } from '../../shared/engine/village';
import { villagers } from '../../shared/engine/villagers';
import { selectName, type Nomination } from './names';
import type { Store, Write } from './store';
import type { Ghosts } from '../../shared/protocol';

const metaKey = 'village';
const usersKey = 'players';
const editionKey = (day: number) => `edition:${day}`;
const routesKey = (day: number) => `walks:${day}`;
const claimKey = (scope: string) => `reddit:${scope}`;
const removedKey = (lane: string) => `lane-removed:${lane}`;
const ghostKey = (day: number) => `ghosts:${day}`;

interface Meta { day: number; date: string; sealed: boolean; wear: string }
interface Credit { user: string; kind: 'trails' | 'names' }
interface CachedGhosts { ghosts: Omit<Ghosts, 'fasterThan' | 'people'>; sample: [string, string][]; times: Record<string, number>; expires: number }
export const emptyStats: Stats = { streak: 0, lastDay: 0, total: 0, trails: 0, names: 0 };
const json = <T>(value: string | undefined): T | undefined => value ? JSON.parse(value) as T : undefined;
const write = (key: string, value: unknown, field?: string): Write => [key, JSON.stringify(value), field];
export const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const nextDate = (date: string) => utcDate(Date.parse(date) + 86_400_000);

export function villageService(store: Store, seed: string, now: () => number = Date.now) {
  const world = generateWorld(seed);
  const civilDay = () => utcDate(now());
  async function init() {
    const existing = json<Meta>(await store.get(metaKey));
    if (existing) return existing;
    return store.atomic([metaKey], async () => {
      const current = json<Meta>(await store.get(metaKey));
      if (current) return [current, []];
      const { edition, wear } = foundingDay(world, civilDay());
      const meta: Meta = { day: 1, date: edition.date, sealed: false, wear };
      return [meta, [write(metaKey, meta), write(editionKey(1), edition)]];
    });
  }

  async function edition(day: number) {
    const value = json<Edition>(await store.get(editionKey(day)));
    if (!value) return;
    const lanes = await Promise.all(value.lanes.map(async (lane) => {
      if (!lane.name || !await store.get(removedKey(lane.id))) return lane;
      return { ...lane, name: undefined };
    }));
    return { ...value, lanes };
  }

  async function stats(user: string | undefined) {
    return user && json<Stats>(await store.field(usersKey, user)) || { ...emptyStats };
  }

  async function walk(day: number, user: string | undefined) {
    return user ? json<Walk>(await store.field(routesKey(day), user)) ?? null : null;
  }

  async function submit(day: number, user: string, tiles: number[]) {
    const snapshot = await edition(day);
    if (!snapshot) return { error: 'That walk is unavailable.' } as const;
    const errand = snapshot.errand;
    const time = validateRoute(costs(world, unpack(snapshot.tiers), errand.weather), tiles, errand.start, errand.goal);
    if (time === undefined) return { error: 'Draw one connected line from start to finish.' } as const;

    type Submission = { error: string } | { walk: Walk; stats: Stats };
    return store.atomic<Submission>([metaKey, usersKey, routesKey(day)], async () => {
      const meta = await init();
      const before = await stats(user);
      const existing = await walk(day, user);
      if (existing) return [{ walk: existing, stats: before }, []];
      if (meta.day !== day || meta.sealed || meta.date !== civilDay()) {
        return [{ error: 'This edition has closed. Open today’s errand to walk.' }, []];
      }
      const entry: Walk = { route: encodeRoute(tiles), time, stars: stars(time, errand.par), at: now() };
      const after = {
        ...before, total: before.total + 1, lastDay: day,
        streak: before.lastDay === day - 1 ? before.streak + 1 : 1,
      };
      return [{ walk: entry, stats: after }, [write(routesKey(day), entry, user), write(usersKey, after, user)]];
    });
  }

  async function snapshotWalks(day: number) {
    const walks: Record<string, Walk> = {};
    for await (const [user, raw] of store.sweep(routesKey(day))) walks[user] = JSON.parse(raw) as Walk;
    return walks;
  }

  async function ghosts(snapshot: Edition, user: string | undefined, player: Walk | null): Promise<Ghosts> {
    const key = ghostKey(snapshot.day);
    let cached = json<CachedGhosts>(await store.get(key));
    if (!cached || cached.expires < now()) {
      const walks = await snapshotWalks(snapshot.day);
      const heat = new Float64Array(AREA);
      const all = Object.entries(walks);
      for (const [, walk] of all) {
        for (const tile of decodeRoute(walk.route)?.slice(1, -1) ?? []) heat[tile]++;
      }
      cached = {
        expires: now() + 30_000,
        sample: all.sort(([a], [b]) => hash(`${snapshot.day}:${a}`) - hash(`${snapshot.day}:${b}`))
          .slice(0, 41).map(([id, value]) => [id, value.route]),
        ghosts: {
          villagers: villagers(world, unpack(snapshot.tiers), snapshot.errand, snapshot.day).filter((route) => route.length > 1).map(encodeRoute),
          heat: pack(heat.map((value) => Math.min(255, Math.round(value * 255 / Math.max(1, all.length))))),
        },
        times: Object.fromEntries(all.map(([id, value]) => [id, value.time])),
      };
      const next = cached;
      await store.atomic([key], async () => {
        const prior = json<CachedGhosts>(await store.get(key));
        return [undefined, prior && prior.expires >= now() ? [] : [write(key, next)]];
      });
    }
    const others = Object.entries(cached.times).filter(([id]) => id !== user);
    const fasterThan = player && others.length > 0
      ? Math.round(100 * others.filter(([, time]) => time > player.time).length / others.length)
      : null;
    const people = cached.sample.filter(([id]) => id !== user).slice(0, 40).map(([, route]) => route);
    return { ...cached.ghosts, people, fasterThan };
  }

  async function advance(nominations: (lane: Lane) => Promise<Nomination[]>) {
    await init();
    const sealed = await store.atomic<Meta | undefined>([metaKey], async () => {
      const meta = json<Meta>(await store.get(metaKey))!;
      if (meta.date >= civilDay()) return [undefined, []];
      if (meta.sealed) return [meta, []];
      return [meta, [write(metaKey, { ...meta, sealed: true })]];
    });
    if (!sealed) return false;
    const prior = (await edition(sealed.day))!;
    const eligible = prior.lanes.filter((lane) => lane.formed === prior.day);
    const credits: Credit[] = [];
    const cutoff = Date.parse(nextDate(sealed.date));
    const input = await Promise.all(eligible.map(async (lane) => [lane,
      selectName((await nominations(lane)).filter((reply) => reply.at < cutoff))] as const));
    const { edition: output, wear, blazers } = advanceVillage(
      world, prior, sealed.wear, await snapshotWalks(sealed.day), nextDate(sealed.date),
    );
    const additions: Write[] = [];
    for (const [lane, name] of input) {
      const active = output.lanes.find(({ id }) => id === lane.id);
      if (!active || !name) continue;
      active.name = name.name;
      additions.push(write(`named-by-reply:${name.id}`, lane.id));
      if (name.user) credits.push({ user: name.user, kind: 'names' });
    }
    for (const user of Object.values(blazers)) credits.push({ user, kind: 'trails' });

    return store.atomic([metaKey, usersKey], async () => {
      const current = json<Meta>(await store.get(metaKey))!;
      if (current.day !== sealed.day || !current.sealed) return [false, []];
      const ledger = new Map<string, Stats>();
      for (const { user, kind } of credits) {
        const score = ledger.get(user) ?? await stats(user);
        score[kind]++;
        ledger.set(user, score);
      }
      const next: Meta = { day: output.day, date: output.date, wear, sealed: false };
      return [true, [
        write(metaKey, next), write(editionKey(output.day), output),
        ...additions, ...Array.from(ledger, ([user, score]) => write(usersKey, score, user)),
      ]];
    });
  }

  const isPending = (value: string | undefined) => value === 'pending' || Boolean(value?.startsWith('pending:'));
  const pendingSince = (value: string) => Number(value.slice('pending:'.length)) || 0;
  const RETRY_AFTER = 10 * 60_000;

  async function redditReference(scope: string) {
    const reference = json<string>(await store.get(claimKey(scope)));
    return isPending(reference) ? undefined : reference;
  }

  // Claims a Reddit write before making it, so retries never duplicate a post or
  // comment. An unconfirmed claim is first recovered by searching Reddit. When
  // the search proves nothing was created and the claim is stale, the write is
  // retried under a fresh claim instead of being abandoned for the day.
  async function publishOnce(
    scope: string,
    publish: () => Promise<string | undefined>,
    recover?: () => Promise<string | undefined>,
  ) {
    const key = claimKey(scope);
    const marker = `pending:${now()}`;
    const claim = await store.atomic([key], async () => {
      const current = json<string>(await store.get(key));
      return current ? [current, []] : ['new', [write(key, marker)]];
    });
    if (claim !== 'new' && !isPending(claim)) return claim;
    let value: string | undefined;
    if (claim === 'new') value = await publish();
    else {
      value = await recover?.();
      if (!value && recover && now() - pendingSince(claim) >= RETRY_AFTER) {
        const retry = await store.atomic([key], async () => {
          const current = json<string>(await store.get(key));
          return current === claim ? [true, [write(key, `pending:${now()}`)]] : [false, []];
        });
        if (retry) value = await publish();
      }
    }
    if (value) await store.atomic([key], async () => [undefined, [write(key, value)]]);
    return value;
  }

  async function removeNameForReply(reply: string) {
    const key = `named-by-reply:${reply}`;
    await store.atomic([key], async () => {
      const lane = json<string>(await store.get(key));
      return [undefined, lane ? [write(removedKey(lane), true), [key, undefined]] : []];
    });
  }

  return {
    world, init, edition, stats, walk, submit, advance, ghosts, publishOnce, redditReference, removeNameForReply,
    players: (day: number) => store.count(routesKey(day)),
    eraseWalks: async (user: string) => {
      const meta = await init();
      const deletes: Write[] = [[usersKey, undefined, user]];
      for (let day = 1; day <= meta.day; day++) {
        deletes.push([routesKey(day), undefined, user], [ghostKey(day), undefined], [claimKey(`share:${day}:${user}`), undefined]);
      }
      for (let index = 0; index < deletes.length; index += 24) {
        const batch = deletes.slice(index, index + 24);
        await store.atomic(batch.map(([key]) => key), async () => [undefined, batch]);
      }
    },
    closed: (value: Meta) => value.sealed || value.date !== civilDay(),
  };
}
