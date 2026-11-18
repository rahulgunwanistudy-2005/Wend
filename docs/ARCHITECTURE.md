# Wend architecture

```mermaid
flowchart TD
  W["Reddit webviews"] --> A["Hono routes"]
  W --> E["Shared route engine"]
  A --> E
  A --> S["Installation Redis"]
  R["Reddit scheduler"] --> A
  A --> P["Reddit posts and comments"]
```

The terrain seed is the subreddit ID. Grid traversal uses integer centiseconds with a fixed diagonal multiplier. The route starts on the requested landmark and pays for every tile it enters. Impassable side tiles block a diagonal. The server only takes the edition number and route from the client. Dijkstra supplies par, and the same cost functions drive the live client estimate.

An edition stores date, compact wear tiers, errand, active lanes and village streak. Terrain stays reproducible from the seed. The current metadata holds wear and seal state. Routes live in one hash per edition, keyed by the signed-in player's Reddit ID. Submission watches current metadata, stats and the day’s route hash, then writes the player’s validated route and stats in one Redis transaction.

The scheduler seals the previous date first. It scans its route hash in Redis pages, applies wear and decay, chooses eligible lane names, then advances the edition and credits players in a second transaction. The midnight job and the reconciliation job use the same handler. Post and naming-thread creation claim their reference before talking to Reddit. If an external response is lost, the next job looks for the matching app-authored object before it resumes. A failed write with no recoverable object leaves a pending reference for operator review.

After a player finishes, the app samples up to 40 other routes, aggregates heat and computes the share of other walkers the player beat. The cache refreshes at most every 30 seconds in steady state. The village uses eight deterministic NPC routes with falling weight as real participation increases.

The preview uses the same map and route engine with synthetic walks. The production bundle handles Reddit requests through relative Devvit APIs. The filename-based standalone is generated separately for local review.
