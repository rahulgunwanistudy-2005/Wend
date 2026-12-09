import { describe, expect, it, vi } from 'vitest';
import { createWendApp } from '../src/server/app';
import { selectName } from '../src/server/services/names';
import { memoryStore } from '../src/server/services/store';
import { boardFor } from '../src/shared/engine/costs';
import { solve } from '../src/shared/engine/delivery';
import { neighbors } from '../src/shared/engine/route';
import { unpack } from '../src/shared/engine/snapshot';
import { ROUTE_LIMIT } from '../src/shared/engine/types';
import type { Ghosts, Today } from '../src/shared/protocol';

function fixture() {
  let time = Date.parse('2026-11-18T12:00:00Z');
  const seed = 't5_wendtest';
  const ctx: { seed: string; community: string; user?: string; name?: string; day?: number } = {
    seed, community: 'wendtest', user: 't2_a', name: 'alder',
  };
  const store = memoryStore();
  const shared = memoryStore();
  const reddit = {
    createPost: vi.fn(async (_title: string, day: number) => `/r/wendtest/comments/post${day}/`),
    findPost: vi.fn<() => Promise<string | undefined>>().mockResolvedValue(undefined),
    createNamingThread: vi.fn(async () => '/r/wendtest/comments/post1/test/naming/'),
    findNamingThread: vi.fn(async () => undefined),
    nominations: vi.fn(async () => []),
    share: vi.fn<(text: string) => Promise<string>>().mockResolvedValue('/r/wendtest/comments/post1/test/share/'),
    flair: vi.fn(async () => {}),
  };
  const app = createWendApp({ context: () => ctx, store: () => store, sharedStore: () => shared, reddit, now: () => time });
  const get = (url: string) => app.request(url);
  const post = (url: string, data?: unknown) => app.request(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
  const today = async (): Promise<Today> => (await get('/api/today')).json();
  const ghosts = async (): Promise<Ghosts> => (await get('/api/ghosts')).json();
  // The client never sees par before walking, so tests solve the round themselves
  // from the public world and edition, as a perfect player would.
  function parRoute(value: Today) {
    const { errand, tiers } = value.edition;
    return solve(boardFor(value.world, unpack(tiers), errand.weather, errand.rules), errand)!.route;
  }
  // The same route with a step out and back at the start: valid, but slower.
  function slowRoute(value: Today) {
    const { errand, tiers } = value.edition;
    const route = parRoute(value);
    const [aside] = neighbors(boardFor(value.world, unpack(tiers), errand.weather, errand.rules), route[0])[0];
    return [route[0], aside, ...route];
  }
  const as = (user: string, name: string) => { ctx.user = user; ctx.name = name; };
  return {
    ctx, reddit, get, post, today, ghosts, parRoute, slowRoute, as, store, shared,
    tomorrow() { time += 86_400_000; },
    later(ms: number) { time += ms; },
  };
}

describe('Wend app', () => {
  it('bootstraps once and reuses the same post from the moderator menu', async () => {
    const { post, reddit } = fixture();
    const results = await Promise.all([post('/internal/on/install'), post('/internal/on/install')]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(reddit.createPost).toHaveBeenCalledTimes(1);
    const [title, day] = reddit.createPost.mock.calls[0];
    expect(day).toBe(1);
    expect(title).toMatch(/^Wednesday · 4 deliveries in [A-Z][a-z]+ · Day 1$/);
    expect(await (await post('/internal/menu/today')).json()).toEqual({ navigateTo: '/r/wendtest/comments/post1/' });
    expect(reddit.createPost).toHaveBeenCalledTimes(1);
  });

  it('reconciles a post after an ambiguous Reddit write without submitting twice', async () => {
    const { post, reddit } = fixture();
    reddit.createPost.mockRejectedValueOnce(new Error('Response lost after publication'));
    expect((await post('/internal/on/install')).status).toBe(503);
    reddit.findPost.mockResolvedValueOnce('/r/wendtest/comments/recovered/');
    const result = await post('/internal/menu/today');
    expect(await result.json()).toEqual({ navigateTo: '/r/wendtest/comments/recovered/' });
    expect(reddit.createPost).toHaveBeenCalledTimes(1);
  });

  it('retries a daily post that recovery proves was never created', async () => {
    const { post, reddit, later } = fixture();
    reddit.createPost.mockRejectedValueOnce(new Error('Reddit unavailable'));
    expect((await post('/internal/on/install')).status).toBe(503);
    expect(await (await post('/internal/menu/today')).json()).toHaveProperty('showToast');
    expect(reddit.createPost).toHaveBeenCalledTimes(1);
    later(11 * 60_000);
    expect(await (await post('/internal/cron/reset')).json()).toEqual({ ok: true, post: '/r/wendtest/comments/post1/' });
    expect(reddit.createPost).toHaveBeenCalledTimes(2);
    await post('/internal/cron/reset');
    expect(reddit.createPost).toHaveBeenCalledTimes(2);
  });

  it('keeps par, the best route and others’ lines hidden until the day closes', async () => {
    const { today, ghosts, parRoute, post } = fixture();
    const data = await today();
    expect(data.edition.errand).toMatchObject({ par: 0, best: '', insight: 0 });
    expect(data.edition.errand.parcels.length).toBe(4);
    expect(data.edition.errand.powers?.length).toBeGreaterThan(0);
    expect(data.world.valley).toEqual(data.edition.valley);
    await post('/api/walk', { day: 1, route: parRoute(data) });
    const after = await today();
    expect(after.edition.errand).toMatchObject({ par: 0, best: '', insight: 0 });
    expect(after.walk?.stars).toBe(3);
    expect(after.stats.perfects).toBe(1);
    const board = await ghosts();
    expect(board).toMatchObject({ par: 0, best: '', leader: null, people: [], heat: '' });
    expect(board.leaders).toHaveLength(1);
  });

  it('runs one all-Reddit round that players from every community share', async () => {
    const { ctx, get, post, parRoute, slowRoute, as, tomorrow, reddit } = fixture();
    const sharedToday = async (): Promise<Today> => (await get('/api/today?round=reddit')).json();
    const local = await (await get('/api/today')).json() as Today;
    const round = await sharedToday();
    expect(round.round).toBe('reddit');
    expect(round.edition.day).toBe(1);
    expect(round.world.name).not.toBe(local.world.name);
    expect(await (await get('/api/reddit-round')).json()).toMatchObject({ available: true, day: 1, players: 0 });
    // Someone from another subreddit, with its own seed, gets the very same round.
    Object.assign(ctx, { seed: 't5_elsewhere', community: 'elsewhere' });
    as('t2_b', 'birch');
    expect((await sharedToday()).edition.errand).toEqual(round.edition.errand);
    await post('/api/walk?round=reddit', { day: 1, route: parRoute(round) });
    Object.assign(ctx, { seed: 't5_wendtest', community: 'wendtest' });
    as('t2_a', 'alder');
    await post('/api/walk?round=reddit', { day: 1, route: slowRoute(round) });
    const board = await (await get('/api/ghosts?round=reddit')).json() as Ghosts;
    expect(board.leaders.map(({ name }) => name)).toEqual(['birch · r/elsewhere', 'alder · r/wendtest']);
    expect(board.par).toBe(0);
    // The community's own round is untouched, and the shared round makes no posts.
    expect((await (await get('/api/today')).json() as Today).walk).toBeNull();
    const posts = reddit.createPost.mock.calls.length;
    tomorrow();
    const next = await sharedToday();
    expect(next.edition.day).toBe(2);
    expect(reddit.createPost.mock.calls.length).toBe(posts);
    const yesterday = await (await get('/api/ghosts?round=reddit&day=1')).json() as Ghosts;
    expect(yesterday.par).toBeGreaterThan(0);
    expect(yesterday.leaders[0]).toMatchObject({ name: 'birch · r/elsewhere', stars: 3 });
    expect(yesterday.rank).toBe(2);
  });

  it('rebuilds a round left open by an older version, clearing runs that no longer fit it', async () => {
    const { today, parRoute, post, store } = fixture();
    const first = await today();
    await post('/api/walk', { day: 1, route: parRoute(first) });
    // Make the stored state look like an older install: no version tags, no powers, a different round.
    const raw = async (key: string) => JSON.parse((await store.get(key))!);
    const meta = await raw('village');
    const edition = await raw('edition:1');
    delete meta.engine;
    delete edition.errand.engine;
    delete edition.errand.powers;
    edition.errand.parcels = edition.errand.parcels.slice(0, 2);
    await store.atomic([], async () => [undefined, [['village', JSON.stringify(meta)], ['edition:1', JSON.stringify(edition)]]]);
    expect((await post('/api/walk', { day: 1, route: parRoute(first) })).status).toBe(409);
    const rebuilt = await today();
    expect(rebuilt.edition.errand.engine).toBe(2);
    expect(rebuilt.edition.errand.powers?.length).toBeGreaterThan(0);
    expect(rebuilt.edition.errand.parcels).toEqual(first.edition.errand.parcels);
    expect(rebuilt.walk).toBeNull();
    expect(rebuilt.players).toBe(0);
    await post('/api/walk', { day: 1, route: parRoute(rebuilt) });
    expect((await today()).stats).toMatchObject({ total: 1, streak: 1 });
    expect((await today()).walk?.stars).toBe(3);
  });

  it('locks in every finished run and keeps the player’s best', async () => {
    const { today, parRoute, slowRoute, post, later } = fixture();
    const data = await today();
    const first = await (await post('/api/walk', { day: 1, route: slowRoute(data) })).json();
    expect(first).toMatchObject({ improved: true, walk: { tries: 1 } });
    expect(first.stars).toBeLessThan(3);
    later(60_000);
    const best = await (await post('/api/walk', { day: 1, route: parRoute(data) })).json();
    expect(best).toMatchObject({ improved: true, stars: 3, walk: { stars: 3, tries: 2 } });
    later(60_000);
    const worse = await (await post('/api/walk', { day: 1, route: slowRoute(data) })).json();
    expect(worse).toMatchObject({ improved: false, walk: { time: best.walk.time, at: best.walk.at, tries: 3 } });
    expect(worse.time).toBeGreaterThan(best.walk.time);
    const after = await today();
    expect(after.walk?.time).toBe(best.walk.time);
    expect(after.stats).toMatchObject({ total: 1, streak: 1, perfects: 1 });
    expect(after.players).toBe(1);
  });

  it('validates score on the server and accepts one scored walk under simultaneous submissions', async () => {
    const { today, parRoute, post, get } = fixture();
    const data = await today();
    expect((await get('/api/ghosts')).status).toBe(403);
    const route = parRoute(data);
    const results = await Promise.all(Array.from({ length: 8 }, () => post('/api/walk', {
      day: 1, route, score: -100,
    })));
    for (const response of results) {
      expect(response.ok).toBe(true);
      const result = await response.json();
      expect(result.walk.stars).toBe(3);
      expect(result.stats.total).toBe(1);
    }
    expect((await today()).players).toBe(1);
    const ghosts = await (await get('/api/ghosts')).json();
    expect(ghosts.villagers).toHaveLength(8);
    expect(ghosts.people).toHaveLength(0);
    expect(ghosts.fasterThan).toBeNull();
  });

  it('rejects incorrect days, invalid route data and unsigned writes', async () => {
    const { today, parRoute, ctx, post } = fixture();
    const data = await today();
    expect((await post('/api/walk', { day: 1, route: [data.edition.errand.start, data.edition.errand.goal] })).status).toBe(409);
    expect((await post('/api/walk', { day: 1, route: [1, 1.4] })).status).toBe(400);
    expect((await post('/api/walk', { day: 1, route: new Array(ROUTE_LIMIT + 1).fill(data.edition.errand.start) })).status).toBe(400);
    expect((await post('/api/walk', { day: 1, route: parRoute(data).slice(0, -1) })).status).toBe(409);
    ctx.day = 1;
    expect((await post('/api/walk', { day: 2, route: parRoute(data) })).status).toBe(400);
    ctx.user = undefined;
    expect((await post('/api/walk', { day: 1, route: parRoute(data) })).status).toBe(401);
  });

  it('closes at midnight, settles once, reopens play and allows an unchanged rewind', async () => {
    const { today, parRoute, post, get, tomorrow, reddit, ctx } = fixture();
    await post('/internal/on/install');
    const early = await today();
    const route = parRoute(early);
    await post('/api/walk', { day: 1, route });
    tomorrow();
    ctx.user = 't2_b';
    expect((await post('/api/walk', { day: 1, route })).status).toBe(409);
    const calls = await Promise.all([post('/internal/cron/reset'), post('/internal/cron/reset')]);
    expect(calls.every((r) => r.ok)).toBe(true);
    const next = await today();
    expect(next.edition.day).toBe(2);
    expect(next.closed).toBe(false);
    expect(reddit.createPost).toHaveBeenCalledTimes(2);
    const rewound = await (await get('/api/rewind?day=1')).json();
    expect(rewound).toMatchObject({ day: 1, date: early.edition.date, tiers: early.edition.tiers, valley: early.edition.valley });
    expect(rewound.errand.par).toBeGreaterThan(0);
    ctx.day = 1;
    expect((await today()).closed).toBe(true);
    expect((await get('/api/ghosts')).status).toBe(200);
  });

  it('shares only a completed walk and erases saved stats and routes', async () => {
    const { today, parRoute, post, reddit } = fixture();
    const data = await today();
    expect((await post('/api/share')).status).toBe(409);
    await post('/api/walk', { day: 1, route: parRoute(data) });
    expect((await post('/api/share')).ok).toBe(true);
    expect((await post('/api/share')).ok).toBe(true);
    expect(reddit.share).toHaveBeenCalledTimes(1);
    expect(reddit.share.mock.calls[0][0]).toMatch(/^Wend · Wednesday in [A-Z][a-z]+\n\n📦📦📦📦 ★★★ \d+\.\d\ds, matching par\.$/);
    expect((await post('/api/flair')).status).toBe(409);
    expect((await post('/api/forget')).ok).toBe(true);
    expect((await today()).walk).toBeNull();
    expect((await today()).stats.total).toBe(0);
  });

  it('ranks today by time with ties to whoever walked first, and shows names', async () => {
    const { today, ghosts, parRoute, slowRoute, post, as, later } = fixture();
    const data = await today();
    await post('/api/walk', { day: 1, route: slowRoute(data) });
    later(60_000);
    as('t2_b', 'birch');
    await post('/api/walk', { day: 1, route: parRoute(data) });
    later(60_000);
    as('t2_c', 'cedar');
    await post('/api/walk', { day: 1, route: parRoute(data) });
    const board = await ghosts();
    expect(board.leaders.map(({ name, stars, you }) => [name, stars, you])).toEqual([
      ['birch', 3, false], ['cedar', 3, true], ['alder', board.leaders[2].stars, false],
    ]);
    expect(board.leaders[2].time).toBeGreaterThan(board.leaders[0].time);
    expect(board.rank).toBe(2);
    expect(board.walkers).toBe(3);
    expect(board.par).toBe(0);
    expect((await today()).leader).toBe(board.leaders[0].time);
  });

  it('opens a new valley each Monday and names the week’s Pathfinder', async () => {
    const { today, ghosts, parRoute, slowRoute, post, as, tomorrow, ctx, get } = fixture();
    await post('/internal/on/install');
    const first = await today();
    // Wednesday to Sunday in the first valley: alder walks perfectly, birch slowly.
    for (let day = 1; day <= 5; day++) {
      const data = await today();
      expect(data.edition.valley).toEqual(first.edition.valley);
      expect(data.edition.weekday).toBe(day + 1);
      as('t2_a', 'alder');
      await post('/api/walk', { day, route: parRoute(data) });
      as('t2_b', 'birch');
      await post('/api/walk', { day, route: slowRoute(data) });
      if (day === 5) {
        expect(data.edition.errand.parcels).toHaveLength(5);
        const { weekly } = await ghosts();
        expect(weekly.map(({ name, days }) => [name, days])).toEqual([['alder', 5], ['birch', 5]]);
        expect(weekly[0].points).toBe(500);
      }
      tomorrow();
      await post('/internal/cron/reset');
    }
    const monday = await today();
    expect(monday.edition.day).toBe(6);
    expect(monday.edition.weekday).toBe(0);
    expect(monday.edition.valley.monday).toBe(monday.edition.date);
    expect(monday.edition.valley).not.toEqual(first.edition.valley);
    expect(monday.world.name).not.toBe(first.world.name);
    expect(unpack(monday.edition.tiers).every((tier) => tier === 0)).toBe(true);
    as('t2_a', 'alder');
    expect(monday.stats.pathfinders ?? 0).toBe(0);
    expect((await today()).stats.pathfinders).toBe(1);
    expect(await (await post('/api/flair')).json()).toEqual({ text: 'Pathfinder of the week' });
    as('t2_b', 'birch');
    expect((await today()).stats.pathfinders ?? 0).toBe(0);
    // The closing day keeps its own valley in the archive.
    const sunday = await (await get('/api/rewind?day=5')).json();
    expect(sunday.valley).toEqual(first.edition.valley);
    ctx.day = 5;
    expect((await today()).world.name).toBe(first.world.name);
  });

  it('takes the highest-scored valid lane name, breaking ties by time', () => {
    const replies = [
      { id: 'bad', body: 'u/username', score: 20, at: 0 },
      { id: 'spam', body: 'HTTP Example', score: 11, at: 0 },
      { id: 'later', body: 'The Beeches', score: 5, at: 30 },
      { id: 'first', body: '  Juniper Walk ', score: 5, at: 20 },
      { id: 'lower', body: 'Bell Lane', score: 3, at: 10 },
    ];
    expect(selectName(replies)?.name).toBe('Juniper Walk');
  });
});
