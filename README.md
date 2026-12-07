# Wend: one line a day, and your subreddit wears its own paths

![Thirty simulated editions of Wend](docs/assets/rewind-simulation.gif)

**Try the demo, no account needed:** https://wend-demo.onrender.com (simulated, labelled village history; the real game runs inside Reddit).

Wend is a daily walking puzzle for Reddit communities. Draw one line for today's errand, compare it with par, and see where everyone else walked. At midnight UTC, the ground people crossed most wears into paths, lanes and footbridges, and the top-voted reply names each new lane. Each subreddit grows its own village.

In a simulated month with 36 walkers a day, footsteps on worn ground rose from 27% in week one to 89% in week four. [Gallery](docs/gallery) · [Devpost write-up and video script](docs/SUBMISSION.md)

## Play

1. Open today's Wend post and choose **Walk today’s errand**.
2. Draw from **A** to **B**. Pull back over the line to erase it, or choose **Reset line**.
3. Choose **Walk**. The result shows your time, stars, streak, and a replay of the community's routes.

You can use the arrow keys on the map. Q, E, Z and C move diagonally. Backspace removes a step. Lower-cost ground and better crossings save time. Everyone uses the same map and costs for that edition.

On Day 1, the errand runs from the Gate to the Well. In later editions, repeated traffic creates shortcuts. A new lane can open a naming thread where Reddit votes choose its name. Players who helped create a lane or wrote a winning name can choose to wear their earned flair. Rewind shows how the village changed since the first edition.

The result card separates player walks from simulated villagers. The local demo, cover and animation use labelled simulated history. Each real installation starts as a fresh village.

## Run locally

Use Node 24.18 or newer.

```sh
npm ci
npm run verify
npm run simulate -- --days 30 --players 40
```

`npm run preview` builds the standalone demo into `dist/preview`. Add `?days=1` to `?days=40` or `?seed=any-name` to the demo URL to view another day or village. `npm run video` records the sub-60-second video from the demo (see [SUBMISSION.md](docs/SUBMISSION.md)). Open `dist/preview/index.html` directly or serve the folder as a static site; `render.yaml` deploys it to Render. The demo uses labelled simulated history, stores its walk and sound setting in local browser storage, and makes no network requests.

`npm test` runs 17 tests: engine unit tests, fast-check properties (no valid route beats par; malformed routes are always rejected), and Hono route tests against an in-memory Redis double covering one scored walk per player, idempotent nightly resets, Reddit write recovery and lane naming.

## Install and moderate on Reddit

Sign in with `npm run login`. Once the app name is confirmed, run `npx devvit@latest upload` and `npm run playtest` in your test subreddit. Installation creates the first post. **Open today’s Wend** in the subreddit moderator menu finds the current post or opens a new edition when due. Use **Remove Wend lane name from this reply** on the winning Reddit comment to clear its map label. Wend also clears a label when Reddit delivers the comment's deletion event.

Use the game’s **Walk data** disclosure to erase stored routes and stats for the current subreddit. Shared native Reddit comments can be removed in Reddit. Use the installation subreddit's moderator contact for game or lane-name reports.

The app evaluates route continuity and time on the server. Redis keeps the daily snapshots and player records within each installation. The scheduled reset seals the old board, applies wear, and writes the next edition before posting it.

Devvit Journeys record one journey per play: it starts on the first stroke, progresses at the recorded walk and the reveal, and completes when the result card appears.

[Architecture](docs/ARCHITECTURE.md) · [Devvit verification](docs/VERIFIED_APIS.md) · [Art direction](docs/ART.md) · [Submission draft](docs/SUBMISSION.md) · [Progress](PROGRESS.md)
