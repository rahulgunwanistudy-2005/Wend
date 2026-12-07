# Devpost submission

## Wend: one line a day, and your subreddit wears its own paths

**Tagline (under 200 characters)**

Draw today's errand from A to B. At midnight, the ground your subreddit crossed most wears into paths, lanes and footbridges, and the top-voted reply names each new lane.

**Try it in ten seconds, no account:** https://wend-demo.onrender.com (simulated, labelled village history). The real game runs inside Reddit.

---

### Inspiration

Every campus has one. A neat paved walkway runs around the lawn, and a bare brown line cuts straight across it, worn by thousands of people who each only wanted to save a few seconds. Nobody planned it and nobody owns it, but everyone made it. Planners call it a desire path.

A subreddit already works like that. No single post makes the place; the community's habits do. We wanted a daily puzzle where one small act, drawing your route to the well, leaves a trace you can see the next morning, and where a month of those acts adds up to a village that could only belong to that community.

### What it does

Every day, Wend posts one errand, such as **Well → Gate**, on a hand-drawn village map.

1. **Draw** one line from A to B. Woods are slow, worn paths are fast, and the river can only be crossed at a ford, which is slow until it becomes a bridge.
2. **Walk** it. The server scores every step again against that day's frozen board, so a time can't be faked from the browser. You get a time and up to three stars against par.
3. **Reveal.** Today's other walks fade in, so you see where everyone else went.
4. **Overnight**, the ground many people crossed wears in. Busy paths become lanes, quiet ground grows back, and busy fords become footbridges. Tomorrow's map is different because of what the community did today.
5. **Name.** When a lane forms, Wend opens a comment thread. The top-voted reply at the next reset is written on the map.
6. **Blaze.** Walk a new line first and, if others follow it into a lane, you can choose to wear Trailblazer flair.
7. **Rewind** scrubs the village from Day 1 to today.

Every installation starts as an open meadow, so every subreddit grows a different village.

### Built on Reddit's Developer Platform

| Devvit surface | What Wend uses it for |
| --- | --- |
| Devvit Web, inline post entry | Splash map in the feed; tapping opens the full-screen game |
| Server endpoints (Hono) | Route scoring, reveal, archive and naming; the client never decides a score |
| Redis | Each subreddit's village, daily snapshots, one walk per player per day, Rewind history |
| Scheduler | Midnight UTC reset applies wear and posts the next edition; a 15-minute reconcile retries any failed post |
| `submitCustomPost` | The daily errand post |
| Comments and votes | Lane-naming threads; the top reply becomes the map label |
| `onCommentDelete` trigger and a comment menu item | A deleted or moderator-removed winning reply takes its name off the map |
| User flair | Opt-in Trailblazer and Namer flair, only when the player taps to wear it |
| Comments as the user | Optional "share my walk" reply, only on tap |
| Subreddit menu item | "Open today's Wend" for moderators |
| Journeys | One journey per play: first stroke, walk, reveal, result card |

### Design principle

**The client proposes, the server decides.** The browser runs the same route engine to show you an estimate while you draw, but the time that counts is the one the server computes on the sealed board. Nothing that changes the shared village is ever trusted from a client.

### Results

Measured on the demo simulation (`npm run simulate`, seed `wend-demo`, 36 simulated walkers a day). These are simulated players, not real ones.

| What we measured | Result |
| --- | --- |
| Footsteps on worn ground, week one → week four | **27% → 89%** |
| Worn tiles, Day 1 → Day 20 | **0 → 45** |
| Footbridges grown from busy fords by Day 20 | **2** |
| First lane formed and named | Day 9 → Day 10 (Juniper Walk, a simulated name) |
| Property test: generated walks per run, any finished route faster than par | **400 walks, none** |
| Property test: malformed routes accepted | **600 tries, none** |
| Automated tests | **17**, including idempotent nightly resets and Reddit write recovery |

### How we built it

A pure TypeScript engine (28 × 24 grid, costs in centiseconds, Dijkstra for par, wear tiers 0–3) is shared by the Canvas client and the Hono server. The nightly job seals the board, applies wear and decay, settles lane names from comment votes, then writes and posts the next edition. We tuned traffic normalisation, thresholds and regrowth with a 30-day simulation so that a busy shortcut shows up within a week without every errand collapsing into the same walk.

### A bug worth telling

The nightly post is claimed in Redis before Reddit is called, so two overlapping runs can't post twice. In the first version that claim was a plain `pending`. If Reddit failed after the claim, the claim stayed forever and the subreddit simply got no new Wend. Now the claim carries a timestamp. The 15-minute reconcile job only retries when the claim is more than ten minutes old and no post with that title and day exists, so a stuck edition heals itself and a slow one is never doubled. A test drives that exact sequence with a fake clock.

### Challenges

Diagonals had to feel natural on a phone without letting a line slip between two blocked corners. A busy shortcut had to appear on the map without making every errand the same walk. And every simulated thing, the villagers, the demo history, the example lane names, had to be labelled as simulated on screen, so nobody mistakes it for real players.

### What's next

Run the private Reddit playtest on web, iOS and Android, watch five new players use it without help, and verify the first real overnight edition. Then recut the video with footage from the real subreddit.

### Try it out

- Demo: https://wend-demo.onrender.com
- Code: https://github.com/rahulgunwanistudy-2005/Wend
- Reddit app listing and demo post: add once the app is uploaded

---

## Gallery

Upload in this order from [`docs/gallery`](gallery). Reading the captions alone should tell the story.

| File | Caption |
| --- | --- |
| `01-meadow-to-village.jpg` | Day 1 is an open meadow. By Day 20 the same subreddit has worn lanes, a named walk and two footbridges. History in the demo is simulated. |
| `02-draw.jpg` | Today's errand is Well to Gate. Drag one line; worn paths are faster than grass. |
| `03-walk.jpg` | Walk it. The server scores every step again on the sealed board, so every time is fair. |
| `04-reveal-card.jpg` | Then today's other walks appear, and the result card shows your time and stars against par. |
| `05-rewind.jpg` | Rewind scrubs the village day by day. Ground that many people crossed becomes a path; quiet ground grows back. |
| `06-lane-named.jpg` | When a lane forms, Wend asks in the comments. The top-voted reply names it on the map (a simulated name in the demo). |
| `07-results.jpg` | In a simulated month, footsteps on worn ground rose from 27% in week one to 89% in week four. |
| `08-villages.jpg` | Same rules, different seeds: every subreddit grows a different village. |
| `09-end.jpg` | Wend. Every walk leaves a trace. |

## Video (58.97 seconds)

Rebuild with `npm run video` (macOS `say`, ffmpeg and `npx playwright install chromium` once). The file is written to `media/wend-video.mp4`, which is not committed. Upload it to YouTube and paste the link into Devpost.

| Start | On screen | Narration |
| --- | --- | --- |
| 0:00 | Title card; the meadow fades into the Day 20 village | This is Wend, a daily walking puzzle for Reddit. Every walk your subreddit takes wears into its own village. |
| 0:07 | A fingertip draws Well → Gate | Today's errand is Well to Gate. Drag one line. Worn paths are faster than grass. |
| 0:14 | Tap Walk; the walker follows the line | Walk it. The server rechecks every step, so every time is fair. |
| 0:19 | Other walks fade in; the result card | Then today's other walks appear. |
| 0:22 | Rewind scrubs Day 1 → 20 | At midnight, ground that many people crossed becomes a path. Busy paths become lanes, quiet ground grows back, and busy fords become bridges. |
| 0:32 | Camera zooms on Juniper Walk as it forms and is named | When a lane forms, Wend asks in the comments. The top-voted reply names it on the map. |
| 0:38 | Same shot, pulling back | Blaze a new line first, and if others follow, you earn Trailblazer flair. |
| 0:43 | Results card | In a simulated month, a quarter of footsteps used worn ground in week one. By week four, nearly nine in ten. |
| 0:52 | Three villages side by side | Every subreddit grows a different village. |
| 0:55 | End card with the demo link | Wend. Every walk leaves a trace. |

The right-hand caption column carries every line, so the video reads with sound off. Each simulated element is labelled on screen.

## Before submitting

- Upload the app once the name is confirmed, install it in a test subreddit under 200 members, and add the listing and demo post links above.
- Run the five-player playtest. If there is time, recut the Draw and Reveal shots from the real Reddit post (a screen recording on a phone works) and rerun `npm run video`.
- Optionally record the narration in your own voice from the table above and swap it in.
- Upload the video to YouTube (unlisted is fine), complete the Devpost entry with the gallery above, and fill in the hackathon feedback survey.
- Deadline: Dec 8, 6:00 pm PT (Dec 9, 7:30 am IST).
