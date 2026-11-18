import { preview } from './api';

// Devvit Journeys: one journey per play. It starts when the player first
// commits a stroke to the map, progresses at the walk and the reveal, and ends
// (complete) when the result card is on screen. Telemetry never blocks play,
// and the standalone demo sends nothing.
type Client = typeof import('@devvit/analytics/client/reddit').telemetry;

const client: Promise<Client | null> = preview
  ? Promise.resolve(null)
  : import('@devvit/analytics/client/reddit').then(({ telemetry }) => telemetry).catch(() => null);

let started: Promise<boolean> | undefined;
let ended = false;

async function send(action: (telemetry: Client) => Promise<unknown>) {
  try {
    const telemetry = await client;
    if (telemetry) await action(telemetry);
  } catch { /* Analytics are best-effort. */ }
}

export const journeys = {
  ready: () => send((telemetry) => telemetry.appReady()),
  start() {
    started ??= client.then(async (telemetry) => {
      if (!telemetry) return false;
      try { return Boolean((await telemetry.startJourney()).journeyId); } catch { return false; }
    });
    return started;
  },
  async progress(progress: number, action: string) {
    if (!await journeys.start()) return;
    await send((telemetry) => telemetry.progress({ progress, action }));
  },
  async end(stars: number) {
    if (ended || !await journeys.start()) return;
    ended = true;
    await send((telemetry) => telemetry.endJourney({ complete: true, game: { win: stars > 0, score: stars } }));
  },
};
