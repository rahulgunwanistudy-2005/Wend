import { Hono } from 'hono';
import { WEEKDAYS } from '../shared/engine/calendar';
import { errandTitle, laneTitle } from '../shared/engine/village';
import { ROUTE_LIMIT, type Edition, type Lane } from '../shared/engine/types';
import type { Today } from '../shared/protocol';
import type { Nomination } from './services/names';
import type { Store } from './services/store';
import { publicEdition, villageService } from './services/village';

interface AppContext {
  seed: string;
  // Set for the all-Reddit round: its own seed, shared storage, no posts.
  shared?: Store;
  user?: string;
  name?: string;
  day?: number;
  community: string;
}

export interface RedditActions {
  createPost(title: string, day: number): Promise<string>;
  findPost(title: string, day: number): Promise<string | undefined>;
  createNamingThread(post: string, text: string): Promise<string>;
  findNamingThread(post: string, text: string): Promise<string | undefined>;
  nominations(thread: string): Promise<Nomination[]>;
  share(text: string): Promise<string>;
  flair(text: string): Promise<void>;
}

interface Services {
  context(): AppContext;
  store(): Store;
  // Storage every installation shares (Devvit's global Redis), for the all-Reddit round.
  sharedStore?: () => Store;
  reddit: RedditActions;
  now?: () => number;
}

const postScope = (day: number) => `post:${day}`;
// One valley and one daily round for everyone, whichever community they play from.
export const REDDIT_SEED = 'wend:all-of-reddit';
const laneScope = (id: string) => `lane:${id}`;

export function createWendApp(services: Services) {
  const app = new Hono();
  const { reddit } = services;
  const village = (ctx: AppContext) => villageService(ctx.shared ?? services.store(), ctx.seed, services.now);

  // The all-Reddit round when the request asks for it (?round=reddit), else this community's.
  function contextOf(c: { req: { query(name: string): string | undefined } }): AppContext {
    const ctx = services.context();
    if (c.req.query('round') !== 'reddit') return ctx;
    if (!services.sharedStore) throw new Error('The all-Reddit round is unavailable here');
    const day = Number(c.req.query('day'));
    return {
      ...ctx, seed: REDDIT_SEED, shared: services.sharedStore(), day: Number.isSafeInteger(day) && day > 0 ? day : undefined,
      name: ctx.name && `${ctx.name} · r/${ctx.community}`,
    };
  }

  // Every installation's scheduler and every visit can settle the shared round;
  // settling is idempotent, so whichever comes first after midnight does it.
  async function settleShared(ctx: AppContext) {
    const service = village(ctx);
    const current = await service.init();
    if (!service.closed(current)) return false;
    const advanced = await service.advance(async () => []);
    if (advanced) console.info('Wend settled the all-Reddit round');
    return advanced;
  }

  async function selectToday(ctx: AppContext, useCurrent = false) {
    const service = village(ctx);
    const current = await service.init();
    const day = useCurrent ? current.day : ctx.day ?? current.day;
    const edition = await service.edition(day);
    if (!edition) return;
    return { service, current, edition };
  }

  async function getToday(ctx: AppContext): Promise<Today | undefined> {
    if (ctx.shared) await settleShared(ctx);
    const data = await selectToday(ctx);
    if (!data) return;
    const { service, current, edition } = data;
    const [walk, stats, players, leader, todayPost, ...threads] = await Promise.all([
      service.walk(edition.day, ctx.user), service.stats(ctx.user), service.players(edition.day), service.best(edition.day),
      service.redditReference(postScope(current.day)),
      ...edition.lanes.filter((lane) => lane.formed === edition.day && edition.day === current.day)
        .map((lane) => service.redditReference(laneScope(lane.id))),
    ]);
    const closed = edition.day !== current.day || service.closed(current);
    return {
      seed: ctx.seed, edition: publicEdition(edition, closed), world: service.worldOf(edition),
      currentDay: current.day, players, leader,
      walk, stats, signedIn: Boolean(ctx.user), naming: threads.find(Boolean) ?? null, closed,
      todayPost: ctx.shared ? null : todayPost ?? `/r/${ctx.community}`,
      round: ctx.shared ? 'reddit' : 'local',
    };
  }

  async function publish(service: ReturnType<typeof village>, edition: Edition) {
    const title = `${errandTitle(edition)} in ${service.worldOf(edition).name} · Day ${edition.day}`;
    const post = await service.publishOnce(postScope(edition.day),
      () => reddit.createPost(title, edition.day), () => reddit.findPost(title, edition.day));
    if (!post) return;
    for (const lane of edition.lanes.filter((lane) => lane.formed === edition.day)) {
      const text = `A new lane formed from ${laneTitle(lane)}. Reply with a name. At the next reset, the highest-voted eligible reply names the lane. Use 3–24 letters and spaces.`;
      await service.publishOnce(laneScope(lane.id),
        () => reddit.createNamingThread(post, text), () => reddit.findNamingThread(post, text));
    }
    return post;
  }

  async function reset(ctx: AppContext) {
    const service = village(ctx);
    const readNominations = async (lane: Lane) => {
      const thread = await service.redditReference(laneScope(lane.id));
      return thread ? reddit.nominations(thread) : [];
    };
    // A reconciliation tick catches up one missed date without bundling weeks of
    // settlements into a single handler. Installation time remains the epoch.
    const advanced = await service.advance(readNominations);
    const latest = await service.init();
    if (advanced) console.info(`Wend settled day ${latest.day - 1} and opened day ${latest.day} (${latest.date} UTC)`);
    if (!service.closed(latest)) return publish(service, (await service.edition(latest.day))!);
  }

  app.onError((error, c) => {
    console.error('Wend request failed', c.req.path, error.name);
    return c.json({ error: 'Wend could not finish this request. Try again shortly.' }, 503);
  });
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.get('/api/today', async (c) => {
    const data = await getToday(contextOf(c));
    return data ? c.json(data) : c.json({ error: 'This edition is unavailable.' }, 404);
  });
  app.post('/api/walk', async (c) => {
    const ctx = contextOf(c);
    if (!ctx.user) return c.json({ error: 'Sign in to record your walk.' }, 401);
    let body: { day?: unknown; route?: unknown } | null;
    try { body = await c.req.json(); } catch { return c.json({ error: 'Invalid walk.' }, 400); }
    if (!body || typeof body.day !== 'number' || !Number.isSafeInteger(body.day) || body.day < 1 ||
        (ctx.day !== undefined && ctx.day !== body.day) ||
        !Array.isArray(body.route) || body.route.length > ROUTE_LIMIT || !body.route.every(Number.isInteger)) {
      return c.json({ error: 'Invalid walk.' }, 400);
    }
    const result = await village(ctx).submit(body.day, ctx.user, body.route, ctx.name);
    // One line per run, without the player's identity, so live problems can be traced.
    if ('error' in result) console.info(`Wend run rejected on day ${body.day}: ${result.error}`);
    else console.info(`Wend run on day ${body.day}: ${result.time} cs, ${result.stars} stars, ${result.improved ? 'new best' : `best stays ${result.walk.time} cs`}, run ${result.walk.tries ?? 1}`);
    return 'error' in result ? c.json(result, 409) : c.json(result);
  });
  app.get('/api/ghosts', async (c) => {
    const ctx = contextOf(c);
    const data = await selectToday(ctx);
    if (!data) return c.json({ error: 'This edition is unavailable.' }, 404);
    const walk = await data.service.walk(data.edition.day, ctx.user);
    const open = data.edition.day === data.current.day && !data.service.closed(data.current);
    if (!walk && open) return c.json({ error: 'Finish a run to see the leaderboard.' }, 403);
    return c.json(await data.service.ghosts(data.edition, ctx.user, walk, open));
  });
  app.get('/api/rewind', async (c) => {
    const day = Number(c.req.query('day'));
    if (!Number.isSafeInteger(day) || day < 1) return c.json({ error: 'Choose an edition.' }, 400);
    const ctx = contextOf(c);
    const service = village(ctx);
    const [edition, current] = await Promise.all([service.edition(day), service.init()]);
    if (!edition) return c.json({ error: 'This edition is unavailable.' }, 404);
    const open = edition.day === current.day && !service.closed(current);
    return c.json(publicEdition(edition, !open));
  });
  app.post('/api/share', async (c) => {
    const ctx = contextOf(c);
    const data = await selectToday(ctx);
    if (!ctx.user || !data) return c.json({ error: 'Sign in to share a walk.' }, 401);
    const walk = await data.service.walk(data.edition.day, ctx.user);
    if (!walk) return c.json({ error: 'Walk the errand first.' }, 409);
    const { errand } = data.edition;
    const verdict = walk.stars === 3 ? ', matching par' : '';
    const tries = walk.tries && walk.tries > 1 ? ` in ${walk.tries} runs` : '';
    const text = `Wend${ctx.shared ? ' · All of Reddit' : ''} · ${WEEKDAYS[data.edition.weekday]} in ${data.service.worldOf(data.edition).name}\n\n` +
      `${'📦'.repeat(errand.parcels.length)} ${'★'.repeat(walk.stars)}${'☆'.repeat(3 - walk.stars)} ${(walk.time / 100).toFixed(2)}s${verdict}${tries}.`;
    const url = await data.service.publishOnce(`share:${data.edition.day}:${ctx.user}`, () => reddit.share(text));
    return url ? c.json({ url }) : c.json({ error: 'This comment is awaiting confirmation.' }, 409);
  });
  app.post('/api/flair', async (c) => {
    const ctx = contextOf(c);
    if (!ctx.user) return c.json({ error: 'Sign in to wear a flair.' }, 401);
    const stats = await village(ctx).stats(ctx.user);
    const text = stats.pathfinders ? 'Pathfinder of the week' : stats.trails ? 'Trailblazer' : stats.names ? 'Lanewright' : '';
    if (!text) return c.json({ error: 'Earn a credit first: win a week, help wear in a lane or name one.' }, 409);
    await reddit.flair(text);
    return c.json({ text });
  });
  app.post('/api/forget', async (c) => {
    const ctx = services.context();
    if (!ctx.user) return c.json({ error: 'Sign in to erase your history.' }, 401);
    await village(ctx).eraseWalks(ctx.user);
    return c.json({ erased: true });
  });

  app.post('/internal/on/install', async (c) => {
    const ctx = services.context();
    const data = await selectToday(ctx, true);
    if (data) await publish(data.service, data.edition);
    return c.json({ ok: true });
  });
  app.get('/api/reddit-round', async (c) => {
    // Whether the shared round works on this install, and how many play it today.
    if (!services.sharedStore) return c.json({ available: false });
    try {
      const ctx = contextOf({ req: { query: (name: string) => name === 'round' ? 'reddit' : undefined } });
      await settleShared(ctx);
      const service = village(ctx);
      const current = await service.init();
      return c.json({ available: true, day: current.day, players: await service.players(current.day) });
    } catch (error) {
      console.info(`Wend all-Reddit round unavailable: ${error instanceof Error ? error.message : 'unknown error'}`);
      return c.json({ available: false });
    }
  });
  app.post('/internal/cron/reset', async (c) => {
    if (services.sharedStore) {
      try { await settleShared(contextOf({ req: { query: (name: string) => name === 'round' ? 'reddit' : undefined } })); }
      catch (error) { console.info(`Wend all-Reddit round not settled: ${error instanceof Error ? error.message : 'unknown error'}`); }
    }
    const post = await reset(services.context());
    return c.json({ ok: true, post: post ?? null });
  });
  app.post('/internal/menu/today', async (c) => {
    const ctx = services.context();
    const data = await selectToday(ctx, true);
    const post = (data && !data.service.closed(data.current))
      ? await publish(data.service, data.edition) : await reset(ctx);
    return c.json(post ? { navigateTo: post } : { showToast: 'Today’s edition is awaiting confirmation.' });
  });
  app.post('/internal/on/comment-delete', async (c) => {
    const data = await c.req.json<{ commentId?: string }>();
    if (data.commentId?.startsWith('t1_')) await village(services.context()).removeNameForReply(data.commentId);
    return c.json({ ok: true });
  });
  app.post('/internal/menu/remove-name', async (c) => {
    const data = await c.req.json<{ targetId?: string }>();
    if (data.targetId?.startsWith('t1_')) await village(services.context()).removeNameForReply(data.targetId);
    return c.json({ showToast: 'The reply was checked against Wend’s lane names.' });
  });
  return app;
}
