import { boardFor } from '../../shared/engine/costs';
import { walkRoute } from '../../shared/engine/delivery';
import { decodeRoute, encodeRoute, stars } from '../../shared/engine/route';
import { hash } from '../../shared/engine/rng';
import { pack, unpack } from '../../shared/engine/snapshot';
import { generateWorld } from '../../shared/engine/terrain';
import { AREA, type Edition, type Lane, type Stats, type Valley, type Walk } from '../../shared/engine/types';
import { advanceVillage, foundingDay } from '../../shared/engine/village';
import { ENGINE, errandFor } from '../../shared/engine/errand';
import { villagers } from '../../shared/engine/villagers';
import { selectName, type Nomination } from './names';
import type { Store, Write } from './store';
import type { Attempt, Ghosts, Leader } from '../../shared/protocol';

const metaKey = 'village';
const usersKey = 'players';
const valleysKey = 'valleys';
const editionKey = (day: number) => `edition:${day}`;
const routesKey = (day: number) => `walks:${day}`;
const bestKey = (day: number) => `best:${day}`;
const claimKey = (scope: string) => `reddit:${scope}`;
const removedKey = (lane: string) => `lane-removed:${lane}`;
const ghostKey = (day: number) => `ghosts:${day}`;

// engine: the round generator of the current day's round; older rounds are rebuilt while open.
interface Meta { day: number; date: string; sealed: boolean; wear: string; engine?: number }
type Kind = 'trails' | 'names' | 'pathfinders';
interface Credit { user: string; kind: Kind }
interface Entry { id: string; time: number; at: number; name?: string; route: string }
interface CachedGhosts {
  villagers: string[];
  heat: string;
  entries: Entry[];
  weekly: (Leader & { id: string })[];
  expires: number;
}
export const emptyStats: Stats = { streak: 0, lastDay: 0, total: 0, trails: 0, names: 0, pathfinders: 0, perfects: 0 };
const json = <T>(value: string | undefined): T | undefined => value ? JSON.parse(value) as T : undefined;
const write = (key: string, value: unknown, field?: string): Write => [key, JSON.stringify(value), field];
export const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const nextDate = (date: string) => utcDate(Date.parse(date) + 86_400_000);
const byTime = (a: { time: number; at: number }, b: { time: number; at: number }) => a.time - b.time || a.at - b.at;
// Weekly points: 100 for matching par, less the further over it.
export const points = (time: number, par: number) => Math.round(100 * par / Math.max(par, time));

// Par and the best route stay on the server until the day closes.
export function publicEdition(edition: Edition, reveal: boolean): Edition {
  return reveal ? edition : { ...edition, errand: { ...edition.errand, par: 0, best: '', insight: 0 } };
}

export function villageService(store: Store, seed: string, now: () => number = Date.now) {
  const worldOf = (edition: Pick<Edition, 'valley'>) => generateWorld(seed, edition.valley);
  const civilDay = () => utcDate(now());
  async function init() {
    const existing = json<Meta>(await store.get(metaKey));
    if (existing) return existing.engine === ENGINE || existing.sealed || existing.date !== civilDay() ? existing : upgrade();
    return store.atomic([metaKey], async () => {
      const current = json<Meta>(await store.get(metaKey));
      if (current) return [current, []];
      const { edition, wear } = foundingDay(seed, civilDay());
      const meta: Meta = { day: 1, date: edition.date, sealed: false, wear, engine: ENGINE };
      return [meta, [write(metaKey, meta), write(editionKey(1), edition), write(valleysKey, [edition.valley])]];
    });
  }

  // A round still open when a new version installs is rebuilt with the new
  // generator (same valley and roads). Runs on the old round no longer fit it,
  // so they are cleared; players' day counts are not counted twice.
  async function upgrade() {
    return store.atomic<Meta>([metaKey], async () => {
      const meta = json<Meta>(await store.get(metaKey))!;
      if (meta.engine === ENGINE || meta.sealed || meta.date !== civilDay()) return [meta, []];
      const current = json<Edition>(await store.get(editionKey(meta.day)))!;
      const previous = meta.day > 1 ? json<Edition>(await store.get(editionKey(meta.day - 1))) : undefined;
      const sameValley = previous?.valley.monday === current.valley.monday ? previous?.errand : undefined;
      const errand = errandFor(worldOf(current), unpack(current.tiers), current.date, current.day, sameValley);
      const next: Meta = { ...meta, engine: ENGINE };
      const writes: Write[] = [write(editionKey(meta.day), { ...current, errand }), write(metaKey, next)];
      // The same round built again (only the version tag differs) keeps its runs.
      const same = JSON.stringify({ ...current.errand, engine: ENGINE }) === JSON.stringify(errand);
      if (!same) writes.push([routesKey(meta.day), undefined], [bestKey(meta.day), undefined], [ghostKey(meta.day), undefined]);
      console.info(`Wend rebuilt day ${meta.day} with round engine ${ENGINE}${same ? ' (unchanged, runs kept)' : ' (runs cleared)'}`);
      return [next, writes];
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

  async function stats(user: string | undefined): Promise<Stats> {
    return { ...emptyStats, ...user && json<Stats>(await store.field(usersKey, user)) };
  }

  async function walk(day: number, user: string | undefined) {
    return user ? json<Walk>(await store.field(routesKey(day), user)) ?? null : null;
  }

  async function best(day: number) {
    return json<{ time: number; at: number }>(await store.get(bestKey(day)))?.time ?? null;
  }

  async function submit(day: number, user: string, tiles: number[], name?: string) {
    const snapshot = await edition(day);
    if (!snapshot) return { error: 'That walk is unavailable.' } as const;
    const { errand } = snapshot;
    const board = boardFor(worldOf(snapshot), unpack(snapshot.tiers), errand.weather, errand.rules);
    const trip = walkRoute(board, errand, tiles);
    if (!trip) return { error: 'Deliver every parcel, then finish at B, with one connected line.' } as const;
    const time = trip.time;

    type Submission = { error: string } | Attempt;
    await init();
    return store.atomic<Submission>([metaKey, usersKey, routesKey(day), bestKey(day)], async () => {
      const meta = json<Meta>(await store.get(metaKey))!;
      // The round may have been rebuilt since this route was drawn.
      const fresh = await edition(day);
      if (fresh?.errand.engine !== errand.engine) return [{ error: 'Today’s round was just updated. Reopen it to play the new round.' }, []];
      const before = await stats(user);
      const existing = await walk(day, user);
      if (meta.day !== day || meta.sealed || meta.date !== civilDay()) {
        return [{ error: 'This round has closed. Open today’s round to play.' }, []];
      }
      const score = stars(time, errand.par);
      const tries = (existing?.tries ?? 1) + Number(Boolean(existing));
      const improved = !existing || time < existing.time;
      const entry: Walk = improved
        ? { route: encodeRoute(tiles), time, stars: score, at: now(), name, tries }
        : { ...existing, tries };
      const after: Stats = existing || before.lastDay === day ? { ...before } : {
        ...before, total: before.total + 1, lastDay: day,
        streak: before.lastDay === day - 1 ? before.streak + 1 : 1,
      };
      if (time === errand.par && existing?.time !== errand.par) after.perfects = (after.perfects ?? 0) + 1;
      const record = json<{ time: number; at: number }>(await store.get(bestKey(day)));
      const writes = [write(routesKey(day), entry, user), write(usersKey, after, user)];
      if (!record || time < record.time) writes.push(write(bestKey(day), { time, at: entry.at }));
      return [{ walk: entry, stats: after, time, stars: score, improved }, writes];
    });
  }

  async function snapshotWalks(day: number) {
    const walks: Record<string, Walk> = {};
    for await (const [user, raw] of store.sweep(routesKey(day))) walks[user] = JSON.parse(raw) as Walk;
    return walks;
  }

  // The days of the valley that `snapshot` belongs to, up to and including it.
  async function weekOf(snapshot: Edition) {
    const days: Edition[] = [snapshot];
    for (let day = snapshot.day - 1; day >= 1 && days.length < 7; day--) {
      const earlier = await edition(day);
      if (!earlier || earlier.valley.monday !== snapshot.valley.monday) break;
      days.unshift(earlier);
    }
    return days;
  }

  async function weekly(snapshot: Edition) {
    const totals = new Map<string, Leader & { at: number; id: string; points: number }>();
    for (const day of await weekOf(snapshot)) {
      for (const [user, walk] of Object.entries(await snapshotWalks(day.day))) {
        const entry = totals.get(user) ?? { name: walk.name ?? 'A walker', time: 0, points: 0, stars: 0, days: 0, at: walk.at, id: user };
        entry.points += points(walk.time, day.errand.par);
        entry.time += walk.time;
        entry.stars += walk.stars;
        entry.days = (entry.days ?? 0) + 1;
        entry.at = Math.min(entry.at, walk.at);
        if (walk.name) entry.name = walk.name;
        totals.set(user, entry);
      }
    }
    return [...totals.values()].sort((a, b) => b.points - a.points || a.at - b.at);
  }

  // While the round is open, other players' lines, the heat map, par and the
  // best route stay hidden, so nobody can copy the winning line.
  async function ghosts(snapshot: Edition, user: string | undefined, player: Walk | null, open = false): Promise<Ghosts> {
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
        villagers: villagers(worldOf(snapshot), unpack(snapshot.tiers), snapshot.errand, snapshot.day)
          .filter((route) => route.length > 1).map(encodeRoute),
        heat: pack(heat.map((value) => Math.min(255, Math.round(value * 255 / Math.max(1, all.length))))),
        entries: all.map(([id, walk]) => ({ id, time: walk.time, at: walk.at, name: walk.name, route: walk.route })),
        weekly: (await weekly(snapshot)).slice(0, 25).map((entry) => {
          const { at, ...leader } = entry;
          void at;
          return leader;
        }),
      };
      const next = cached;
      await store.atomic([key], async () => {
        const prior = json<CachedGhosts>(await store.get(key));
        return [undefined, prior && prior.expires >= now() ? [] : [write(key, next)]];
      });
    }
    const ranked = [...cached.entries].sort(byTime);
    const others = ranked.filter(({ id }) => id !== user);
    const fasterThan = player && others.length > 0
      ? Math.round(100 * others.filter(({ time }) => time > player.time).length / others.length) : null;
    const sample = [...others].sort((a, b) => hash(`${snapshot.day}:${a.id}`) - hash(`${snapshot.day}:${b.id}`)).slice(0, 40);
    const label = (entry: { id: string; name?: string }) => entry.name ?? (entry.id === user ? 'You' : 'A walker');
    const rank = user ? ranked.findIndex(({ id }) => id === user) + 1 || null : null;
    return {
      people: open ? [] : sample.map(({ route }) => route),
      villagers: cached.villagers,
      heat: open ? '' : cached.heat,
      fasterThan,
      best: open ? '' : snapshot.errand.best,
      par: open ? 0 : snapshot.errand.par,
      leader: open ? null : ranked[0]?.route ?? null,
      leaders: ranked.slice(0, 10).map((entry) => ({
        name: label(entry), time: entry.time, stars: stars(entry.time, snapshot.errand.par), you: entry.id === user,
      })),
      rank,
      walkers: ranked.length,
      weekly: cached.weekly.slice(0, 10).map(({ id, ...leader }) => ({ ...leader, you: id === user })),
    };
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
    const history = json<Valley[]>(await store.get(valleysKey)) ?? [prior.valley];
    const { edition: output, wear, blazers, newValley } = advanceVillage(
      seed, prior, sealed.wear, await snapshotWalks(sealed.day), nextDate(sealed.date), history.slice(0, -1),
    );
    const additions: Write[] = [];
    // Names settle on the lanes that exist after the reset. When the valley
    // changes overnight, they are written onto the closing day for the archive.
    const named = newValley ? { ...prior, lanes: prior.lanes.map((lane) => ({ ...lane })) } : output;
    for (const [lane, name] of input) {
      const active = named.lanes.find(({ id }) => id === lane.id);
      if (!active || !name) continue;
      active.name = name.name;
      additions.push(write(`named-by-reply:${name.id}`, lane.id));
      if (name.user) credits.push({ user: name.user, kind: 'names' });
    }
    if (newValley) {
      additions.push(write(editionKey(prior.day), named), write(valleysKey, [...history, output.valley].slice(-60)));
      const winner = (await weekly(prior))[0];
      if (winner) credits.push({ user: winner.id, kind: 'pathfinders' });
    }
    for (const user of Object.values(blazers)) credits.push({ user, kind: 'trails' });

    return store.atomic([metaKey, usersKey], async () => {
      const current = json<Meta>(await store.get(metaKey))!;
      if (current.day !== sealed.day || !current.sealed) return [false, []];
      const ledger = new Map<string, Stats>();
      for (const { user, kind } of credits) {
        const score = ledger.get(user) ?? await stats(user);
        score[kind] = (score[kind] ?? 0) + 1;
        ledger.set(user, score);
      }
      const next: Meta = { day: output.day, date: output.date, wear, sealed: false, engine: ENGINE };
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
    worldOf, init, edition, stats, walk, best, submit, advance, ghosts, publishOnce, redditReference, removeNameForReply,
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
