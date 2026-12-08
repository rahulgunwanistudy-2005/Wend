# Devvit rules review

Reviewed [Reddit's Devvit Rules](https://developers.reddit.com/docs/devvit_rules) on Nov 18, 2026.

| Area | Implementation | Live check |
| --- | --- | --- |
| Data and storage | Redis is scoped to the installation. The game keeps Reddit IDs, scored routes, stats and references needed to run the village. No external recipients or credentials. | Verify the install permission surface and erasure results. |
| User consent | Finishing a round records it; the player draws every step. User comments require an explicit **Share** tap, and flair requires an explicit wear action. | Verify Reddit's consent prompt for acting as a user and attribution in the resulting comment. Verify flair scope and behavior. |
| Erasure and moderation | The `/api/forget` route erases a player's saved runs and stats; the in-game button was removed at the owner's request, so erasure is handled on request through modmail. Winning replies can be unlinked by a comment deletion event or a moderator action. The game filters names and omits removed or spam nominations. | Verify each event from a real installation. Use Reddit’s normal reporting tools and install subreddit modmail for reports. |
| Honest activity | Real routes, NPC villagers and simulated preview history have separate labels. Replay returns routes without public user identifiers. | Confirm the labels on each client. |
| External services | The application requests no external HTTP access, uses bundled fonts, and links to Reddit content within the community. | Verify the upload manifest. |
| Analytics | Journeys use Reddit's own `@devvit/analytics` SDK and send only journey start, progress, end and stars. No third-party analytics. The standalone demo sends nothing. | Check recorded receipts and the dashboard before making any analytics claim. |
