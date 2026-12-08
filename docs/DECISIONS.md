# Wend decisions

## Nov 18, 2026

- Use the official Devvit Web Vite build plugin, vanilla TypeScript in the webviews, and Hono on the server. The template library lists Hello World, React, Three.js, Phaser, Unity, GameMaker, and Payments. The first two informed the setup. The npm registry was unreachable and the template wizard requires Reddit authentication, so the starter was assembled locally and locked to the available Devvit 0.13.7 packages. Use Node 24.18+ as documented in Reddit's current quickstart. Review the current SDK release once npm access returns.
- The only interactive screens in M0 are the temporary platform probes. They use one shared stylesheet. Preserve the brief's hand-inked Canvas map for the game UI.
- The install and comment probes claim their respective Redis field atomically before making a Reddit write. If Reddit's response is ambiguous, retain the pending marker so an automatic retry cannot create a duplicate. Production reset will need explicit checkpoints and recovery for external writes.
- Track the scheduled probe and live Journeys acceptance independently. The analytics package is unavailable locally and Reddit's review controls ingestion. The future game events remain first committed walk, reveal, and end-card completion.
- Keep `wend` as the tentative app slug. The public listing lookup was inconclusive. Confirm the name with Rahul before upload. A first upload can create a private playtest subreddit, so a separate manual subreddit is optional for M0.

## Playable build

- Complete local work before Reddit registration per the follow-up request. Keep the real installation and native app tests explicit in the release checklist.
- Use a 28 × 24 grid seeded by subreddit, with integer-centisecond scoring and no diagonal clipping. Named lanes are connected regions of mature paths. One edition is active per UTC date.
- Seal the date before aggregation. Keep score and stats writes transactional, and create Reddit posts and comments after the new edition is durable. Recover ambiguous app-authored writes by matching the object already created on Reddit.
- Keep a nightly reset and a reconciliation tick at minute 7, 22, 37 and 52. Reconciliation advances one missing edition at a time.
- Generate a standalone HTML preview with simulated history. It runs without local servers or credentials. Browser testing in this session was limited by the local-file policy, so native and responsive behavior need a live playtest.
- Use seeded property cases in Vitest because fast-check could not be installed from the available cache. Journeys and on-Reddit verification remain release tasks.

## Nov 19, 2026

- The npm registry is reachable again. Upgrade Devvit from 0.13.7 to 0.15.4 (`@devvit/web`, `@devvit/start`) and add `@devvit/analytics` 0.15.4. Types, tests and both builds passed unchanged after the upgrade.
- Wire Devvit Journeys with Reddit's analytics SDK. Its server half ships as an Express router, so the server entry routes `/api/telemetry/*` to a small Express app and everything else to Hono rather than re-implementing the router. One journey per play: start on the first stroke, progress at the recorded walk and the reveal, end (complete, with stars as score) once the card is on screen. Returning players who already walked do not start a journey.
- Replace seeded property loops with fast-check properties now that it installs: random goal-leaning walks never beat par, and random gapped, repeated or impassable routes are always rejected.
- Fix a stuck daily post. A failed `submitCustomPost` left the claim as `pending` forever, so recovery searched Reddit on every tick and never retried. Claims now carry their timestamp. If recovery finds nothing and the claim is over 10 minutes old, the write is retried under a fresh claim. Writes without a recovery search (player share comments) still never retry, so a lost response cannot post a player's comment twice.
- Host the standalone demo as a static site on Render so judges and playtesters can try Wend without a Reddit account. The demo build sets `window.WEND_DEMO`, so it uses simulated, labelled history on any host and sends no API or analytics requests. Reddit remains the real game; the Render page is a labelled demo.

## Dec 8, 2026

- Rahul judged the walk-from-A-to-B game "borderline boring": with one start and one finish there was nothing to decide. Keep the worn roads and Reddit layer, and make each day a round of deliveries whose best order is the puzzle. A subreddit-versus-subreddit game is a separate, later project on the same engine (Devvit's `redis.global` makes cross-installation state possible).
- A new valley every Monday, never repeating a layout within 16 weeks (Jaccard overlap under 0.4 on terrain and landmarks). Roads worn in earlier in the week stay; doors and pickups move daily.
- Creativity and difficulty rise through the week: one new rule a day (pickups, ferry, hillsides, opening hours, carry two, then everything with carry three) and a rising insight target. "Insight" compares par with human-like habits rather than with other exact algorithms, because the first version of the filter compared optimal algorithms and found no gap.
- Keep par hidden until the player walks (Rahul's call). The feed and splash still show the fastest time so far as a time to beat.
- Stars tighten to 3★ within 2% of par and 2★ within 12%, since par is now exact and reachable.
- The server sends the world in `/api/today`. A seeded generator using `sort(() => rand() - .5)` produced different rounds in Node and the browser; shuffles now use Fisher–Yates, and clients no longer regenerate today's world.
