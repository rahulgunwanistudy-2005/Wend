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
