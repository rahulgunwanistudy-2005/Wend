# Wend: a new valley every Monday, a new round of deliveries every day

![Twenty simulated days of Wend across three weekly valleys](docs/assets/rewind-simulation.gif)

**Try the demo, no account needed:** https://wend-demo.onrender.com (simulated, labelled walkers and history; the real game runs inside Reddit).

Wend is a daily route puzzle for Reddit communities. Each day you get a round of parcels to deliver across a hand-drawn valley. Draw one line from A that hands every parcel to its door, then finish at B. Gold medallions on the map are powers: a clock that takes 10s off, a horse that makes every later step 40% faster, and a rope for crossing water and rocks. The order, and which powers are worth the detour, are yours to find. Par is the exact best time, and it stays secret until the day ends.

Your subreddit's walks wear the ground. Busy ground becomes paths, then lanes, and busy fords become footbridges, so the roads you all made yesterday are there today, but the doors have moved. On Monday a new valley appears, and no layout comes back within four months.

The week gets harder. Monday is three parcels and the clock. Then come pickups and the horse, the ferry and the rope, hillsides, opening hours, a carry limit, and on Sunday all of it at once. Every round is generated so that the best route beats the obvious plans, including "grab every power first": in our simulation the best simple strategy takes 24% longer than par on Monday, 59% on Tuesday and 74–80% from Wednesday to Sunday. Three stars only go to a route that matches par.

[Gallery](docs/gallery) · [Devpost write-up and video script](docs/SUBMISSION.md)

## Play

1. Open today's Wend post and choose **Play today's round**. A small note on the map explains the new rule of the day.
2. Draw from **A**. The line locks with a chime at each stop where a parcel is picked up or handed over, or a power is taken. Pull back over the line to erase it, or use undo (↶) and start over (⟲).
3. When every parcel is delivered and you reach **B**, your run locks in by itself: your time and stars appear, and your rank among today's players. Choose **Run again** as often as you like. A faster run replaces your best; a slower one changes nothing.
4. See today's leaderboard (best run per player; ties go to whoever set the time first) and this week's (up to 100 points a day). The week's leader earns Pathfinder of the week flair when the valley changes.
5. When the day closes, par and the best route are shown on that day's post.

On the map, arrow keys move, Q, E, Z and C move diagonally, F takes the ferry from a jetty, and Backspace removes a step.

| Day | Round | Powers | New today |
| --- | --- | --- | --- |
| Monday | 3 parcels, 1 pickup | Clock | Deliveries, in a new valley |
| Tuesday | 4 parcels, 2 pickups | Clock, horse | The horse: every later step 40% faster |
| Wednesday | 4 parcels, 1 pickup | Clock, horse, rope | The rope and the ferry: cross water |
| Thursday | 4 parcels, 2 pickups | All three | Hillsides: downhill is fast, uphill is slow |
| Friday | 5 parcels, 2 pickups | All three | Opening hours: arrive early and you wait on the step |
| Saturday | 5 parcels, 1 pickup | All three | Two hands: carry at most two |
| Sunday | 5 parcels, 2 pickups | All three | The Grand Errand: everything, carry at most three |

Stars: three for matching par exactly, two within 5% of it, one for any finished round.

When a lane forms, Wend opens a comment thread and the top-voted reply names it on the map. Rewind scrubs every valley your subreddit has walked.

The local demo, cover and animation use labelled simulated walkers and history. Each real installation starts with a fresh valley and no walkers.

## Run locally

Use Node 24.18 or newer.

```sh
npm ci
npm run verify
npm run simulate -- --days 21 --players 30
```

`npm run preview` builds the standalone demo into `dist/preview`. Add `?days=1` to `?days=40` or `?seed=any-name` to the demo URL to open another day or village. `npm run video` records the sub-60-second video from the demo (see [SUBMISSION.md](docs/SUBMISSION.md)). `render.yaml` deploys the demo to Render. The demo stores your best run and sound setting in local browser storage and makes no network requests.

`npm test` runs 26 tests: engine unit tests (calendar, valley rotation with no repeat inside 16 weeks across two years, step costs, ferry encoding, deliveries, waits, carry limits, each power's effect, exact par for every weekday), fast-check properties (800 random delivery routes that also pick up powers, none beat par; corrupted routes are always rejected), and Hono route tests against an in-memory Redis double (par and routes hidden while the day is open, auto-locked runs that keep the best, leaderboards and ties, the Monday rollover with Pathfinder credit, idempotent nightly resets and Reddit write recovery).

## Install and moderate on Reddit

Sign in with `npm run login`, then run `npx devvit@latest upload` and `npx devvit@latest install <subreddit> playwend@<version>` (the app is registered as `playwend`; it is installed in r/playwend_dev). Installation creates the first post. **Open today’s Wend** in the subreddit moderator menu finds the current post or opens a new round when due. Use **Remove Wend lane name from this reply** on a winning comment to clear its map label.

Leaderboards show Reddit usernames and times. Routes are only drawn after the day closes, without names. `POST /api/forget` still erases a player's stored routes and stats for the subreddit; the in-game button was removed to keep the screen clear.

The server builds every valley and round, keeps par, the best route and other players' lines hidden until the day closes, and scores each route itself. Redis keeps the daily snapshots and player records within each installation. The scheduled reset seals the old day, applies wear, opens a new valley on Mondays, and writes the next round before posting it.

[Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Devvit verification](docs/VERIFIED_APIS.md) · [Art direction](docs/ART.md) · [Submission](docs/SUBMISSION.md) · [Progress](PROGRESS.md)
