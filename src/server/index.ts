import { createTelemetryRouter } from '@devvit/analytics/server/reddit';
import { context, createServer, getServerPort, reddit, redis } from '@devvit/web/server';
import { getRequestListener } from '@hono/node-server';
import express from 'express';
import { createWendApp } from './app';
import { redisStore } from './services/store';

function postId(url: string): `t3_${string}` {
  const id = url.match(/\/comments\/([a-z0-9]+)(?:\/|$)/i)?.[1];
  if (!id) throw new Error('Reddit did not return a post link');
  return `t3_${id}`;
}

function commentId(url: string): `t1_${string}` {
  const id = url.match(/\/comments\/[a-z0-9]+\/[^/]+\/([a-z0-9]+)(?:\/|$)/i)?.[1];
  if (!id) throw new Error('Reddit did not return a comment link');
  return `t1_${id}`;
}

const app = createWendApp({
  context: () => ({
    seed: context.subredditId, user: context.userId, name: context.username, community: context.subredditName,
    day: typeof context.postData?.day === 'number' ? context.postData.day : undefined,
  }),
  store: () => redisStore(redis),
  sharedStore: () => redisStore(redis.global),
  reddit: {
    async createPost(title, day) {
      const { permalink } = await reddit.submitCustomPost({
        subredditName: context.subredditName, title, entry: 'default', postData: { day },
      });
      return permalink;
    },
    async findPost(title, day) {
      const appUser = await reddit.getAppUser();
      if (!appUser) return;
      const posts = await reddit.getNewPosts({ subredditName: context.subredditName, limit: 40 }).get(40);
      for (const post of posts) {
        if (post.title === title && post.authorId === appUser.id && (await post.getPostData())?.day === day) return post.permalink;
      }
    },
    async createNamingThread(post, text) {
      return (await reddit.submitComment({ id: postId(post), text })).permalink;
    },
    async findNamingThread(post, text) {
      const appUser = await reddit.getAppUser();
      if (!appUser) return;
      const root = postId(post);
      const comments = await reddit.getComments({ postId: root, depth: 1, limit: 100 }).get(100);
      return comments.find((reply) => reply.parentId === root && reply.authorId === appUser.id &&
        reply.body === text && !reply.removed)?.permalink;
    },
    async nominations(thread) {
      const parent = await reddit.getCommentById(commentId(thread));
      const replies = await reddit.getComments({ postId: parent.postId, commentId: parent.id, sort: 'top', depth: 1, limit: 100 }).get(100);
      return replies.filter((reply) => reply.parentId === parent.id && !reply.removed && !reply.spam)
        .map((reply) => ({ id: reply.id, user: reply.authorId, body: reply.body, score: reply.score, at: reply.createdAt.getTime() }));
    },
    async share(text) {
      if (!context.postId) throw new Error('Open the errand post to comment');
      return (await reddit.submitComment({ id: context.postId, text, runAs: 'USER' })).permalink;
    },
    async flair(text) {
      const username = context.username ?? await reddit.getCurrentUsername();
      if (!username) throw new Error('Sign in to wear flair');
      await reddit.setUserFlair({ subredditName: context.subredditName, username, text });
    },
  },
});

// Journeys ship as an Express router in @devvit/analytics. Requests under its
// base path go to that router; everything else is served by the Hono app.
const journeys = express();
journeys.use(createTelemetryRouter());
const game = getRequestListener(app.fetch);

createServer((request, response) => {
  if (request.url?.startsWith('/api/telemetry/')) journeys(request, response);
  else void game(request, response);
}).listen(getServerPort());
