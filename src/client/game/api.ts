import type { Edition, Stats, Walk } from '../../shared/engine/types';
import type { Ghosts, Today } from '../../shared/protocol';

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

const local = () => import('./demo').then(({ demo }) => demo);
export const api = {
  today: () => preview ? local().then((demo) => demo.today()) : request<Today>('/api/today'),
  walk: (day: number, route: number[]) => preview ? local().then((demo) => demo.submit(route)) :
    request<{ walk: Walk; stats: Stats }>('/api/walk', 'POST', { day, route }),
  ghosts: () => preview ? local().then((demo) => demo.ghosts()) : request<Ghosts>('/api/ghosts'),
  rewind: (day: number) => preview ? local().then((demo) => demo.edition(day)) : request<Edition>(`/api/rewind?day=${day}`),
  share: () => request<{ url: string }>('/api/share', 'POST'),
  flair: () => request<{ text: string }>('/api/flair', 'POST'),
  forget: () => preview ? local().then((demo) => demo.forget()) : request<{ erased: boolean }>('/api/forget', 'POST'),
};

export async function navigate(url: string) {
  if (preview) location.href = url;
  else (await host)?.navigateTo(url);
}
