# Wend build progress

| Milestone | Planned IST | Status on Nov 19 |
| --- | --- | --- |
| M0 Setup | Nov 17 | Upgraded to Devvit 0.15.4. Config and SDK types checked locally. Live install and webview checks pending Devvit login and app-name confirmation. |
| M1 Engine | Nov 18–19 | Deterministic terrain, scoring, wear, lanes, weather, villagers and snapshots implemented. Thirty simulation frames generated. The day-30 map has 29 lane tiles, three bridge tiles and two simulated names. |
| M2 Vertical slice | Nov 20–21 | Playable UI and real Devvit entrypoints built. Seventeen tests pass across the engine, fast-check properties and Hono routes. A failed daily post now retries once recovery proves it was never created. |
| Nov 21 gate | Nov 21 | Simulation reviewed locally. Five unassisted playtests and device checks pending. |
| M3 Social | Nov 22–26 | Ghosts, stats, naming, flair, share and moderator tools implemented. Journeys wired through `@devvit/analytics`. Live receipt and dashboard checks pending. |
| Demo launch | Nov 27 | Standalone web demo hosted on Render (labelled simulated history). Reddit playtest after app registration. Public subreddit and demo post pending. |
| M4 Craft | Nov 28–Dec 3 | Bundled fonts, Canvas art, keyboard controls, audio, reduced motion and Rewind implemented. Native phone checks pending. |
| M5 Package | Dec 4–6 | README, simulated cover and Rewind animation, compliance notes, Devpost copy and video script prepared. Real screenshots and video pending. |
| Submit | Dec 7 | Rahul submits once the live checks and capture are done. |

Nov 19: verified the whole project (type-check, lint, tests, Devvit build, standalone demo played end to end in a browser at desktop and 375 px). Fixed the stuck daily-post claim and the demo walk count, wired Journeys, added property tests, and made the standalone demo hostable. Run `npm run verify`, then open `dist/preview/index.html`.

Next: Rahul signs in to Devvit and confirms the `wend` slug, then follow the live checklist in `docs/VERIFIED_APIS.md` (install, playtest post, reset, naming, Journeys receipts, native audio). Gate playtests with five first-time players remain due Nov 21.

Dec 8: redesigned the game around delivery rounds after Rahul's review. Weekly valleys with no repeat inside 16 weeks; daily rounds with pickups, the ferry, hillsides, opening hours and carry limits; an exact par solver and a creativity filter that rises through the week; hidden par; daily and weekly leaderboards with Pathfinder of the week. 24 tests pass (`npm run verify`), the demo was played end to end at desktop and 375 px, and the video, gallery, cover and GIF were recut (56.5 s). Still pending: Devvit login and upload once the name is confirmed, the live checklist in `docs/VERIFIED_APIS.md`, five-player playtests, and the YouTube upload.

Dec 9: uploaded to Reddit. `wend` was taken, so the app is registered as `playwend` (v0.0.1); players still see "Wend". Installed in the private playtest subreddit r/playwend_dev, where the install created the Day 1 post. Still pending: the rest of the live checklist in `docs/VERIFIED_APIS.md`, five-player playtests, and the YouTube upload.

Dec 9 (later): after Rahul's first live round, made the game harder and cleaner. Powers on spare cottages (clock −10s, horse +40% speed, rope across water and rock), an exact solver that plans them, and rounds chosen as the most creative of 48 candidates (the best simple plan takes 24% longer than par on Monday, 59% on Tuesday, 74–80% from Wednesday). Runs lock in automatically and keep the player's best; three stars only at par; par and all routes hidden until the day closes. New minimal game screen for phones and desktop; Walk data button removed. 26 tests pass; v0.0.3 is installed in r/playwend_dev. Video, gallery, cover and GIF recut. Still pending: five-player playtests and the YouTube upload.

Dec 9 (evening): fixes from Rahul's second live session. An open round left over from an older version is rebuilt with the current rules on the next visit (it had no powers and Monday's plan). The villager lines that looked like a suggested route are gone. The feed card refreshes after play and shows your best. Each round shows when it closes in the player's time, and a closed round points to the next day. A note over the map now says when a door is reached before its parcel was collected, or when B is reached with parcels left, and the map fits the screen. A Reddit-wide shared round was built and removed: Devvit's global Redis is not enabled for this app. 27 tests pass. playwend 0.0.10 is submitted for Reddit's app review; after approval it goes into a public home subreddit. New 94.5 s video narrated with Apple's Ava (Premium) voice.
