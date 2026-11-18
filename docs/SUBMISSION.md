# Devpost submission draft

## Wend

**One-line description**

Draw a route for today's errand and help wear tomorrow's paths into a village that belongs to your subreddit.

**Inspiration**

Footpaths sometimes show up exactly where a planner forgot to put a walkway. People take the same shortcut often enough, and eventually the grass gives way. We wanted a daily puzzle where that ordinary act could leave a visible trace on a community’s map.

**What it does**

On a Wend post, draw from the starting marker to the destination and walk your line. You get a time and up to three stars against par. When the walk finishes, the community’s routes appear on the map. At the next reset, paths wear in where people walked, quiet ground grows back, and heavily used fords can become bridges. Every subreddit gets its own village. When a lane forms, Reddit replies and votes choose what the map calls it.

**How we built it**

Wend runs on Devvit Web with a Canvas map, a TypeScript route engine and a Hono server. The browser uses the engine to estimate a route and the server independently scores it against that day's frozen board. The scheduled job settles today’s routes and writes tomorrow's edition. Installation-scoped Redis preserves the village and its Rewind history.

**Challenges and what we learned**

A busy shortcut should show up on the map without turning every errand into the same walk. We tuned traffic normalization, thresholds and decay using a 30-day simulation. We also had to make diagonals feel natural on touch while preventing them from slipping between two blocked tiles. The map’s ink, stones and river waves now do part of the teaching.

**What’s next**

Run the private Reddit playtest on web, iOS and Android, watch five new players use it unaided, and verify the first real overnight edition. Then capture a demo from the real subreddit. The simulated history is available for rehearsing the Rewind shot and should be labelled wherever shown.

## Video under 60 seconds

| Time | Screen | Caption |
| --- | --- | --- |
| 0–5s | Open the daily post and draw from A to B | Draw today’s errand |
| 5–15s | Tap Walk, follow the walker, then reveal the other routes | See where your subreddit walked |
| 15–30s | Open Rewind and run the time-lapse | Shared routes wear in overnight |
| 30–40s | Show a real naming thread and the winning label on the next map | Reddit votes name the lanes |
| 40–50s | Show par, stars, village streak and earned flair | Compare your route with par |
| 50–58s | Show [cover artwork](assets/wend-cover.png) and the live post slug | Wend |

## Before submitting

- Fill in the real Devvit app listing and the public demo post in a subreddit under 200 members.
- Replace any simulated named-lane example with an actual test thread where possible. Label the simulated Rewind if it remains in the cut.
- Record and upload the video. Confirm the newest post loads when signed out and scoring works when signed in.
- Complete the Devpost entry and the hackathon feedback survey.
