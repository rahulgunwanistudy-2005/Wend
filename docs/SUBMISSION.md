# Devpost submission

## Wend: a new valley every Monday, a new round of deliveries every day

**Tagline (under 200 characters)**

Deliver every parcel in one line. Pick the order and the powers worth the detour. Only a perfect route earns three stars. Your subreddit's walks wear roads into a new valley each week.

**Try it in ten seconds, no account:** https://wend-demo.onrender.com (simulated, labelled walkers and history). The real game runs inside Reddit.

---

### Inspiration

Every campus has a desire path: a bare line across the lawn, worn by thousands of people who each wanted to save a few seconds. Nobody planned it, but everyone made it.

Our first version of Wend was only that: draw a line from A to B, and watch the community's footsteps wear into paths. It was pretty, and when we looked at it honestly, it was not a game. With one start and one finish there was nothing to figure out. So we kept the worn roads and gave every day a real decision: a round of deliveries whose best order is not the obvious one.

### What it does

Each day, Wend posts a round of parcels on a hand-drawn valley map.

1. **Plan.** Some parcels leave from A, some wait at landmarks to be picked up, and each goes to a numbered door. Gold medallions on spare cottages are **powers**: the clock takes 10s off your time, the horse makes every later step 40% faster, and the rope lets you cross water and rocks. You choose the order, and which powers are worth the detour.
2. **Draw** one line from A. It locks with a chime at every stop where a parcel changes hands or a power is taken, and you finish at B. Woods are slow, worn roads are fast, and rivers are crossed at fords, bridges, the ferry, or anywhere once you hold the rope.
3. **Lock in.** The moment the round is complete, your time locks in. There is no submit button. Run again as often as you like; a faster run replaces your best. The server rescores every run on that day's sealed board.
4. **Chase par.** Par, the exact best time, stays secret until the day ends, and so do the best route and other players' lines, so nobody can copy the winner. Three stars only for matching par; two within 5%.
5. **Compete.** Today's leaderboard ranks each player's best run, ties to whoever set the time first. The weekly board awards up to 100 points a day; the week's leader earns **Pathfinder of the week** flair. When the day closes, the post shows par and the best route.
6. **Wear.** Overnight, ground the community crossed most becomes paths, lanes and footbridges. Those roads stay for the rest of the week, but tomorrow's doors are different, so the best route changes every day. New lanes get names from the top-voted comment.
7. **Move on.** Every Monday a new valley is generated, and no layout comes back within 16 weeks.

The week climbs: Monday is three parcels and the clock; then pickups and the horse, the ferry and the rope, hillsides, opening hours, a carry limit, and on Sunday the Grand Errand with all of them.

### Creative routes win, by construction

Every round is generated and then tested before it is published. An exact solver (Dijkstra over position, parcel state and powers taken, with one distance field per movement mode) finds par. Wend then plays the round with simple human habits: the nearest door by eye, the nearest by straight line, "stick to the roads", the careful nearest-first order, and "grab every power first". Wend draws 48 candidate rounds and publishes the one where par beats the best habit by the widest margin, requiring that both nearest-first and powers-first are traps. Generation takes 50–300 ms per round.

### Built on Reddit's Developer Platform

| Devvit surface | What Wend uses it for |
| --- | --- |
| Devvit Web, inline post entry | Splash with today's round and the time to beat in the feed; tapping opens the full-screen game |
| Server endpoints (Hono) | Valley and round generation, hidden par, route scoring with powers, best-run leaderboards, Rewind and naming |
| Redis | Each subreddit's valleys, daily snapshots, each player's best run of the day, weekly totals |
| Scheduler | Midnight UTC reset applies wear, opens a new valley on Mondays and posts the next round; a 15-minute reconcile retries any failed post |
| `submitCustomPost` | The daily round post, such as "Friday · 4 deliveries in Elderdale · Day 18" |
| Comments and votes | Lane-naming threads; the top reply becomes the map label |
| `onCommentDelete` trigger and a comment menu item | A deleted or moderator-removed winning reply takes its name off the map |
| User flair | Opt-in Pathfinder of the week, Trailblazer and Lanewright flair |
| Comments as the user | Optional "share my result" reply, only on tap |
| Journeys | One journey per play: first stroke, locked-in run, result card |

### Results

Measured with the shipped engine on simulated villages (`npm run simulate`; 8 villages × 4 weeks, 40 simulated walkers per round). These are simulated players, not real ones.

| What we measured | Monday | Sunday |
| --- | --- | --- |
| How much longer the best obvious plan takes than par (median) | **24%** | **78%** |
| Simulated walkers who match par | **4.5%** | **0%** |

Tuesday's median margin is 59%, and Wednesday to Sunday sit between 74% and 80%. The simulated walkers follow habits and do not plan powers, so a real player who plans can do much better; the point is that no simple habit comes close.

| Check | Result |
| --- | --- |
| Most similar pair of valleys within 16 weeks, over two simulated years | 0.35 overlap (limit 0.40) |
| Random valid delivery routes faster than par, powers included (property test) | **800 tried, none** |
| Corrupted routes accepted (gaps, foreign tiles, unfinished) | **300 tried, none** |
| Automated tests | **26**, including each power's effect, hidden par, best-run locking, ties, the Monday rollover and Reddit write recovery |

### How we built it

A pure TypeScript engine is shared by the Canvas client and the Hono server: seven valley archetypes on a 28 × 24 grid, integer centisecond costs, a ferry hop, hillside slopes, powers that switch the walker onto a faster or rope-passable board, and a delivery runner that both the live estimate and the server score use. The server sends the day's world to the client, so every device draws exactly the board the server scores. We tuned the weekday targets by simulating months of rounds until the creative margin climbed steadily through the week.

### A bug worth telling

The browser and the server once disagreed about the same day's round: the doors and opening times differed. Both ran the same seeded generator, but two shuffles used `sort(() => rand() - .5)`, which depends on the JavaScript engine's sort algorithm, so V8 in Node and the browser could consume the random stream differently. We replaced them with a seeded Fisher–Yates shuffle, and the server now sends the world it scores, so no device regenerates it.

### Challenges

Making "creative" measurable. Our first filter compared par with perfect algorithms and found no gap at all. Comparing par with the habits people actually use, and requiring a trap in the careful order, is what made the weekday ladder work. Our first playtester then told us Tuesday was far too easy and that everyone would tie at par. Powers, keeping the most creative of 48 candidates, exact-par three stars and hiding every route until the day closes fixed both. And every simulated thing, the walkers, the demo history, the example lane names, is labelled as simulated on screen.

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
| `02-draw.jpg` | Friday's round: five parcels, two waiting at landmarks, doors that open late. Draw one line that delivers them all. |
| `03-locked-in.jpg` | Finish and your time locks in. No submit button. Run again as often as you like; your best counts. |
| `04-powers.jpg` | Gold medallions are powers: 10s off, a horse for speed, a rope across the water. The best route here takes all three. |
| `05-new-best.jpg` | A new best at par earns three stars. Par and others' routes stay secret until the day ends. Leaderboard walkers in the demo are simulated. |
| `06-roads-stay.jpg` | Roads worn in on earlier days stay all week. The doors move every day, so the best route changes. |
| `07-results.jpg` | Rounds are built so creative routes win: the best obvious plan takes 24% longer than par on Monday and 78% longer on Sunday (simulated). |
| `08-valleys.jpg` | Three simulated weeks, three valleys. No layout returns within four months. |
| `09-end.jpg` | Wend. Find the better way. |

## Video (94.5 seconds)

Rebuild with `npm run video` (macOS `say` with the free **Ava (Premium)** voice from System Settings → Accessibility → Read & Speak, ffmpeg, and `npx playwright install chromium` once). The video is written to `media/wend-video.mp4` with captions in `media/wend-video.srt` and a thumbnail in `media/wend-thumbnail.jpg`; none are committed. `bash scripts/video/assets.sh` rebuilds the README cover and Rewind GIF.

| On screen | Narration |
| --- | --- |
| Title card; Monday's fresh valley fades into the same valley on Sunday | This is Wend, a daily delivery puzzle that lives inside a Reddit post. Every Monday brings a new valley, and every day, a fresh round of parcels. |
| Friday's round: A and the numbered doors | You start at A. Each numbered door is waiting for a parcel. |
| The "Gate → Well" chip is ringed | Some parcels must be collected first. The chip shows where to pick it up, and where it goes. |
| A fingertip draws a nearest-first route | Draw one line, with your finger or mouse. Visit every door, then finish at B. Water, rocks and forest slow you down, so the shortest-looking line is rarely fastest. |
| The run locks in at 73.52s, one star; tap Run again | Reach B, and your time locks in by itself. No submit button. Seventy-three seconds: one star. Runs are unlimited, and your best counts. So, again. |
| A second route takes the horse, the rope and the clock | The gold medallions are powers: ten seconds off, a faster horse, and a rope across water and rocks. |
| New best: 36.71s, three stars | A smarter order, the right powers: thirty-six seconds. That's par, and three stars. |
| The (simulated) leaderboard opens | Par stays secret until midnight, so nobody can copy it. The leaderboard ranks everyone's best. |
| Rewind steps Monday to Friday in the same valley | Every walk wears roads into the valley. The roads stay all week, while the doors move daily. |
| Results card, 24% → 78% | And the week gets harder: pickups, a ferry, slopes, opening hours, a carry limit. By Sunday, the obvious plan takes nearly eighty percent longer than par. |
| Three valleys side by side | Every run is checked on the server. The week's winner earns Pathfinder flair, then a new valley arrives. |
| End card with the demo link | Wend. One line, one valley, one community. Find the better way. |

The right-hand caption column carries every line, so the video reads with sound off. Each simulated element is labelled on screen.

## Before submitting

- Add the demo post link from r/playwend_dev above.
- Run the five-player playtest. If there is time, recut the drawing shots from the real Reddit post and rerun `npm run video`.
- Upload the video to YouTube (unlisted is fine) with `media/wend-video.srt` as captions, complete the Devpost entry with the gallery above, and fill in the hackathon feedback survey.
- Deadline: Dec 8, 6:00 pm PT (Dec 9, 7:30 am IST).
