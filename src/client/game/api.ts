import type { Edition } from '../../shared/engine/types';
import type { Attempt, Ghosts, RedditRound, Today } from '../../shared/protocol';

declare global { interface Window { WEND_DEMO?: boolean } }

// The standalone demo build sets WEND_DEMO so it runs on any static host with
// simulated history. Local files and localhost fall back to the demo too.
export const preview = window.WEND_DEMO === true || location.protocol === 'file:' ||
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
export const host = preview ? Promise.resolve(null) : import('@devvit/web/client');

async function request<T>(path: string, method = 'GET', payload?: object): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error ?? 'Wend is taking a moment. Try again.');
  }
  return await response.json() as T;
}

// The game plays either this community's round or the one all of Reddit shares.
// Devvit opens the game page without a query string, so the choice made on the
// feed card travels in storage and is read once.
const picked = (() => {
  if (new URLSearchParams(location.search).get('round') === 'reddit') return true;
  try {
    const wanted = localStorage.getItem('wend-round') === 'reddit' && !location.pathname.includes('splash');
    localStorage.removeItem('wend-round');
    return wanted;
  } catch { return false; }
})();
export const sharedRound = !preview && picked;
const scoped = (path: string) => sharedRound ? `${path}${path.includes('?') ? '&' : '?'}round=reddit` : path;

const local = () => import('./demo').then(({ demo }) => demo);
export const api = {
  today: () => preview ? local().then((demo) => demo.today()) : request<Today>(scoped('/api/today')),
  walk: (day: number, route: number[]) => preview ? local().then((demo) => demo.submit(route)) :
    request<Attempt>(scoped('/api/walk'), 'POST', { day, route }),
  ghosts: (day?: number) => preview ? local().then((demo) => demo.ghosts()) :
    request<Ghosts>(scoped(day ? `/api/ghosts?day=${day}` : '/api/ghosts')),
  rewind: (day: number) => preview ? local().then((demo) => demo.edition(day)) : request<Edition>(scoped(`/api/rewind?day=${day}`)),
  share: () => request<{ url: string }>(scoped('/api/share'), 'POST'),
  flair: () => request<{ text: string }>('/api/flair', 'POST'),
  redditRound: () => preview ? Promise.resolve<RedditRound>({ available: false }) : request<RedditRound>('/api/reddit-round'),
};

// Switch rounds inside the open game page.
export function openRound(reddit: boolean) {
  const url = new URL(location.href);
  if (reddit) url.searchParams.set('round', 'reddit');
  else url.searchParams.delete('round');
  location.href = url.toString();
}

// From the feed card: remember the choice, then ask Devvit to open the game.
export function chooseRound(reddit: boolean) {
  try {
    if (reddit) localStorage.setItem('wend-round', 'reddit');
    else localStorage.removeItem('wend-round');
  } catch { /* Without storage the game opens on the community round. */ }
}

export async function navigate(url: string) {
  if (preview) location.href = url;
  else (await host)?.navigateTo(url);
}
