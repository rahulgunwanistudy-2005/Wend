# Wend: a new valley every Monday, a new round of deliveries every day

![Twenty simulated days of Wend across three weekly valleys](docs/assets/rewind-simulation.gif)

**Try the demo, no account needed:** https://wend-demo.onrender.com (simulated, labelled walkers and history; the real game runs inside Reddit).

Wend is a daily route puzzle for Reddit communities. Each day you get a round of parcels to deliver across a hand-drawn valley. Draw one line from A that hands every parcel to its door, then finish at B. The order is yours to find. Par is the exact best time, and it stays hidden until you walk.

Your subreddit's walks wear the ground. Busy ground becomes paths, then lanes, and busy fords become footbridges, so the roads you all made yesterday are there today, but the doors have moved. On Monday a new valley appears, and no layout comes back within four months.

The week gets harder. Monday is two parcels. Then come pickups, a ferry, hillsides, opening hours, a carry limit, and on Sunday all of it at once. Every round is generated so that the best route beats the obvious plans: in our simulation, the gap between par and the best simple strategy grows from 6% on Monday to 26% on Sunday. The creative route wins the leaderboard.

[Gallery](docs/gallery) · [Devpost write-up and video script](docs/SUBMISSION.md)

## Play

1. Open today's Wend post and choose **Play today's round**. A card explains the new rule of the day.
2. Draw from **A**. The line locks with a chime at each stop where a parcel is picked up or handed over. Pull back over the line to erase it, or use **Undo stop** and **Reset**.
3. When every parcel is delivered, finish at **B** and choose **Walk**. You get your time, stars and par, and Wend tells you what the best route did differently.
4. See today's leaderboard (ties go to whoever walked first) and this week's (up to 100 points a day). The week's leader earns Pathfinder of the week flair when the valley changes.

On the map, arrow keys move, Q, E, Z and C move diagonally, F takes the ferry from a jetty, and Backspace removes a step.

| Day | Round | New today |
| --- | --- | --- |
| Monday | 2 parcels | Deliveries, in a new valley |
| Tuesday | 3 parcels | Pickups: collect a parcel before you can deliver it |
| Wednesday | 3 parcels | The ferry: a fixed-time crossing between two jetties |
| Thursday | 4 parcels | Hillsides: downhill is fast, uphill is slow |
| Friday | 4 parcels | Opening hours: arrive early and you wait on the step |
| Saturday | 4 parcels | Two hands: carry at most two |
| Sunday | 5 parcels | The Grand Errand: everything, carry at most three |

When a lane forms, Wend opens a comment thread and the top-voted reply names it on the map. Rewind scrubs every valley your subreddit has walked.

The local demo, cover and animation use labelled simulated walkers and history. Each real installation starts with a fresh valley and no walkers.

## Run locally

Use Node 24.18 or newer.

```sh
npm ci
npm run verify
npm run simulate -- --days 21 --players 30
```

`npm run preview` builds the standalone demo into `dist/preview`. Add `?days=1` to `?days=40` or `?seed=any-name` to the demo URL to open another day or village. `npm run video` records the sub-60-second video from the demo (see [SUBMISSION.md](docs/SUBMISSION.md)). `render.yaml` deploys the demo to Render. The demo stores its walk and sound setting in local browser storage and makes no network requests.

`npm test` runs 24 tests: engine unit tests (calendar, valley rotation with no repeat inside 16 weeks across two years, step costs, ferry encoding, deliveries, waits, carry limits, exact par for every weekday), fast-check properties (800 random delivery routes, none beat par; corrupted routes are always rejected), and Hono route tests against an in-memory Redis double (hidden par, one scored walk per player, leaderboards and ties, the Monday rollover with Pathfinder credit, idempotent nightly resets and Reddit write recovery).

## Install and moderate on Reddit

Sign in with `npm run login`. Once the app name is confirmed, run `npx devvit@latest upload` and `npm run playtest` in your test subreddit. Installation creates the first post. **Open today’s Wend** in the subreddit moderator menu finds the current post or opens a new round when due. Use **Remove Wend lane name from this reply** on a winning comment to clear its map label.

Use the game’s **Walk data** disclosure to erase stored routes and stats for the current subreddit. Leaderboards show Reddit usernames and times; replays show routes without names.

The server builds every valley and round, keeps par hidden until the player has walked, and scores each route itself. Redis keeps the daily snapshots and player records within each installation. The scheduled reset seals the old day, applies wear, opens a new valley on Mondays, and writes the next round before posting it.

[Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Devvit verification](docs/VERIFIED_APIS.md) · [Art direction](docs/ART.md) · [Submission](docs/SUBMISSION.md) · [Progress](PROGRESS.md)
