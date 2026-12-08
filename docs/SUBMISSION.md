# Devpost submission

## Wend: a new valley every Monday, a new round of deliveries every day

**Tagline (under 200 characters)**

Deliver every parcel in one line, in the order you choose. Par stays hidden until you walk. Your subreddit's walks wear roads into a valley that changes every Monday.

**Try it in ten seconds, no account:** https://wend-demo.onrender.com (simulated, labelled walkers and history). The real game runs inside Reddit.

---

### Inspiration

Every campus has a desire path: a bare line across the lawn, worn by thousands of people who each wanted to save a few seconds. Nobody planned it, but everyone made it.

Our first version of Wend was only that: draw a line from A to B, and watch the community's footsteps wear into paths. It was pretty, and when we looked at it honestly, it was not a game. With one start and one finish there was nothing to figure out. So we kept the worn roads and gave every day a real decision: a round of deliveries whose best order is not the obvious one.

### What it does

Each day, Wend posts a round of parcels on a hand-drawn valley map.

1. **Plan.** Some parcels leave from A, some wait at landmarks to be picked up, and each goes to a numbered door. You choose the order.
2. **Draw** one line from A. It locks with a chime at every stop where a parcel changes hands, and you finish at B. Woods are slow, worn roads are fast, and rivers are crossed at fords, bridges or the ferry.
3. **Walk.** Par, the exact best time, stays hidden until you have walked. The server scores your route itself on that day's sealed board.
4. **Reveal.** You see par, stars, and what the best route did differently ("After Chapel, the best route went to Orchard rather than Bakery"), and you can draw the best route and the leader's route over your own.
5. **Compete.** Today's leaderboard ranks by time, ties to whoever walked first. The weekly board awards up to 100 points a day; the week's leader earns **Pathfinder of the week** flair.
6. **Wear.** Overnight, ground the community crossed most becomes paths, lanes and footbridges. Those roads stay for the rest of the week, but tomorrow's doors are different, so the best route changes every day. New lanes get names from the top-voted comment.
7. **Move on.** Every Monday a new valley is generated, and no layout comes back within 16 weeks.

The week climbs: Monday is two parcels, then pickups, the ferry, hillsides, opening hours, a carry limit, and on Sunday the Grand Errand with all of them.

### Creative routes win, by construction

Every round is generated and then tested before it is published. An exact solver (Dijkstra over position and parcel state) finds par. Wend then plays the round with simple human habits: the nearest door by eye, the nearest by straight line, and "stick to the roads". A round is kept only when par beats every habit by that weekday's target and, from Tuesday on, when the careful nearest-first order is a trap. If the obvious plan is good enough, the round is thrown away and another is drawn; after 48 draws Wend publishes the most creative candidate it found.

### Built on Reddit's Developer Platform

| Devvit surface | What Wend uses it for |
| --- | --- |
| Devvit Web, inline post entry | Splash with today's round and the time to beat in the feed; tapping opens the full-screen game |
| Server endpoints (Hono) | Valley and round generation, hidden par, route scoring, leaderboards, Rewind and naming |
| Redis | Each subreddit's valleys, daily snapshots, one walk per player per day, weekly totals |
| Scheduler | Midnight UTC reset applies wear, opens a new valley on Mondays and posts the next round; a 15-minute reconcile retries any failed post |
| `submitCustomPost` | The daily round post, such as "Friday · 4 deliveries in Elderdale · Day 18" |
| Comments and votes | Lane-naming threads; the top reply becomes the map label |
| `onCommentDelete` trigger and a comment menu item | A deleted or moderator-removed winning reply takes its name off the map |
| User flair | Opt-in Pathfinder of the week, Trailblazer and Lanewright flair |
| Comments as the user | Optional "share my result" reply, only on tap |
| Journeys | One journey per play: first stroke, walk, reveal, result card |

### Results

Measured with the shipped engine on simulated villages (`npm run simulate`; 8 villages × 4 weeks, 40 simulated walkers per round). These are simulated players, not real ones.

| What we measured | Monday | Sunday |
| --- | --- | --- |
| How much faster par is than the best obvious plan (median) | **6%** | **26%** |
| Simulated walkers who find a perfect route | **26%** | **14%** |

| Check | Result |
| --- | --- |
| Most similar pair of valleys within 16 weeks, over two simulated years | 0.35 overlap (limit 0.40) |
| Random valid delivery routes faster than par (property test) | **800 tried, none** |
| Corrupted routes accepted (gaps, foreign tiles, unfinished) | **300 tried, none** |
| Automated tests | **24**, including hidden par, ties, the Monday rollover and Reddit write recovery |

### How we built it

A pure TypeScript engine is shared by the Canvas client and the Hono server: seven valley archetypes on a 28 × 24 grid, integer centisecond costs, a ferry hop, hillside slopes, and a delivery runner that both the live estimate and the server score use. The server sends the day's world to the client, so every device draws exactly the board the server scores. We tuned the weekday targets by simulating months of rounds until the creative margin climbed steadily through the week.

### A bug worth telling

The browser and the server once disagreed about the same day's round: the doors and opening times differed. Both ran the same seeded generator, but two shuffles used `sort(() => rand() - .5)`, which depends on the JavaScript engine's sort algorithm, so V8 in Node and the browser could consume the random stream differently. We replaced them with a seeded Fisher–Yates shuffle, and the server now sends the world it scores, so no device regenerates it.

### Challenges

Making "creative" measurable. Our first filter compared par with perfect algorithms and found no gap at all. Comparing par with the habits people actually use, and requiring a trap in the careful order, is what made the weekday ladder work. And every simulated thing, the walkers, the demo history, the example lane names, is labelled as simulated on screen.

### What's next

Run the private Reddit playtest on web, iOS and Android, and watch five new players use it without help. Then a second game on the same engine: subreddit against subreddit, using Devvit's cross-installation Redis.

### Try it out

- Demo: https://wend-demo.onrender.com
- Code: https://github.com/rahulgunwanistudy-2005/Wend
- Reddit app: https://developers.reddit.com/apps/playwend (playtest in r/playwend_dev); add the demo post link

---

## Gallery

Upload in this order from [`docs/gallery`](gallery). Reading the captions alone should tell the story.

| File | Caption |
| --- | --- |
| `01-new-valley.jpg` | Every Monday brings a new valley. By Sunday, the community's walks have worn roads into it. History in the demo is simulated. |
| `02-draw.jpg` | Friday's round: four parcels, two waiting at landmarks, two doors that open late. Draw one line that delivers them all. |
| `03-hidden-par.jpg` | Your time updates as you draw. Par, the exact best time, stays hidden until you walk. |
| `04-week-rules.jpg` | One new rule a day: pickups, the ferry, hillsides, opening hours, a carry limit, then everything on Sunday. |
| `05-reveal.jpg` | Then Wend shows par, what the best route did differently, and draws it over yours. Leaderboard walkers in the demo are simulated. |
| `06-roads-stay.jpg` | Roads worn in on earlier days stay all week. The doors move every day, so the best route changes. |
| `07-results.jpg` | Rounds are built so creative routes win: par beats the best obvious plan by 6% on Monday and 26% on Sunday (simulated). |
| `08-valleys.jpg` | Three simulated weeks, three valleys. No layout returns within four months. |
| `09-end.jpg` | Wend. Find the better way. |

## Video (56.5 seconds)

Rebuild with `npm run video` (macOS `say`, ffmpeg and `npx playwright install chromium` once). The video is written to `media/wend-video.mp4` with captions in `media/wend-video.srt` and a thumbnail in `media/wend-thumbnail.jpg`; none are committed. `bash scripts/video/assets.sh` rebuilds the README cover and Rewind GIF.

| Start | On screen | Narration |
| --- | --- | --- |
| 0:00 | Title card; Monday's fresh valley fades into the same valley on Sunday | This is Wend, a daily delivery puzzle for Reddit. Every Monday, your subreddit gets a new valley. |
| 0:07 | The "Opening hours" card is dismissed; a fingertip draws Friday's round | Each day brings a round of parcels. Draw one line that delivers them all, in any order you like. |
| 0:13 | The round completes at 73.25s; par reads Hidden | Par, the best possible time, stays hidden until you walk. |
| 0:18 | Tap Walk; the walker delivers each parcel; the week's rules list beside it | The week gets harder: pickups, a ferry, hillsides, opening hours, a carry limit, and on Sunday, everything. |
| 0:27 | Result: 2 stars, 1.95s over par, the explanation; the best route is drawn | Then Wend shows you par, and exactly where the best route went differently. |
| 0:32 | Rewind steps Monday to Friday in the same valley | Your walks wear roads into the valley. They stay all week, but the doors move every day. |
| 0:38 | Results card, 6% → 26% | Every round is built so creative routes win. By Sunday, the obvious plan is a quarter slower than par. |
| 0:45 | Three valleys side by side | The week's leader earns Pathfinder flair. Then a new valley arrives, and no layout returns for four months. |
| 0:53 | End card with the demo link | Wend. Find the better way. |

The right-hand caption column carries every line, so the video reads with sound off. Each simulated element is labelled on screen.

## Before submitting

- Upload the app once the name is confirmed, install it in a test subreddit under 200 members, and add the listing and demo post links above.
- Run the five-player playtest. If there is time, recut the Draw and Reveal shots from the real Reddit post and rerun `npm run video`.
- Upload the video to YouTube (unlisted is fine) with `media/wend-video.srt` as captions, complete the Devpost entry with the gallery above, and fill in the hackathon feedback survey.
- Deadline: Dec 8, 6:00 pm PT (Dec 9, 7:30 am IST).
