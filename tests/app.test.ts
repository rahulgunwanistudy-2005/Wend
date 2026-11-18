import { describe, expect, it, vi } from 'vitest';
import { createWendApp } from '../src/server/app';
import { selectName } from '../src/server/services/names';
import { memoryStore } from '../src/server/services/store';
import { costs } from '../src/shared/engine/costs';
import { shortest } from '../src/shared/engine/pathfind';
import { unpack } from '../src/shared/engine/snapshot';
import { generateWorld } from '../src/shared/engine/terrain';
import type { Today } from '../src/shared/protocol';

function fixture() {
  let time = Date.parse('2026-11-18T12:00:00Z');
  const seed = 't5_wendtest';
  const ctx: { seed: string; community: string; user?: string; day?: number } = {
    seed, community: 'wendtest', user: 't2_a',
  };
  const store = memoryStore();
  const reddit = {
    createPost: vi.fn(async (_title: string, day: number) => `/r/wendtest/comments/post${day}/`),
    findPost: vi.fn<() => Promise<string | undefined>>().mockResolvedValue(undefined),
    createNamingThread: vi.fn(async () => '/r/wendtest/comments/post1/test/naming/'),
    findNamingThread: vi.fn(async () => undefined),
    nominations: vi.fn(async () => []),
    share: vi.fn<(text: string) => Promise<string>>().mockResolvedValue('/r/wendtest/comments/post1/test/share/'),
    flair: vi.fn(async () => {}),
  };
  const app = createWendApp({ context: () => ctx, store: () => store, reddit, now: () => time });
  const get = (url: string) => app.request(url);
  const post = (url: string, data?: unknown) => app.request(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
  const today = async (): Promise<Today> => (await get('/api/today')).json();
  function parRoute(value: Today) {
    const { start, goal, weather } = value.edition.errand;
    return shortest(costs(generateWorld(seed), unpack(value.edition.tiers), weather), start, goal)!.route;
  }
  return {
    ctx, reddit, get, post, today, parRoute,
    tomorrow() { time += 86_400_000; },
    later(ms: number) { time += ms; },
  };
}

describe('Wend app', () => {
  it('bootstraps once and reuses the same post from the moderator menu', async () => {
    const { post, reddit } = fixture();
    const results = await Promise.all([post('/internal/on/install'), post('/internal/on/install')]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(reddit.createPost).toHaveBeenCalledExactlyOnceWith('Day 1 · Gate → Well', 1);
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
      expect(result.walk.time).toBe(data.edition.errand.par);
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
    expect(await (await get('/api/rewind?day=1')).json()).toEqual(early.edition);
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
    expect(reddit.share.mock.calls[0][0]).toMatch(/Gate → Well/);
    expect((await post('/api/flair')).status).toBe(409);
    expect((await post('/api/forget')).ok).toBe(true);
    expect((await today()).walk).toBeNull();
    expect((await today()).stats.total).toBe(0);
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
