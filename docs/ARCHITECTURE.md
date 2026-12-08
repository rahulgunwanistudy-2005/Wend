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

The world seed is the subreddit ID. Every Monday (UTC) `chooseValley` picks an archetype from a per-seed rotation (river, twin rivers, lake, ridges, marsh, forest, oxbow) and a salt, rejecting candidates whose water, rock, woods and landmark fingerprint overlaps any of the last 16 valleys by 0.4 or more (Jaccard). The valley's Monday, salt and kind are stored on every edition, so the server can rebuild any archived world exactly. `/api/today` sends the world itself, so clients draw the board the server scores without regenerating it.

A round (`Errand`) has a start, a goal, parcels `{item, from, to, opens?}`, the day's rules `{pickups, ferry, slopes, hours, capacity}` from the weekday plan, and powers `{kind, tile}` on spare landmarks (clock, swift, rope). `boardFor` turns world, wear tiers and weather into step costs, slopes and the ferry pair. One `Runner` scores routes everywhere: on arriving at a tile it hands over carried parcels addressed there (waiting if the door has not opened), then picks up waiting parcels while there is room. Walking onto a power takes it: the clock adds a 10s bonus subtracted from the final score (opening hours still read the real clock), while the horse and rope switch the runner to a movement mode, a cached variant of the board with cheaper steps or passable water and rock. A valid route starts at A, makes only legal steps on the board for its current mode, delivers every parcel and ends at B.

`solve` runs Dijkstra over (key tile, parcel status, powers taken) using cached shortest-path fields between key tiles, one set per movement mode, and minimises clock time less any bonus. It then rebuilds the route and checks it scores exactly par. `errandFor` draws 48 candidate rounds per day and publishes the one with the largest insight (how much longer the best human-like habit takes than par) among those that are exact, within a time ceiling, and where both the careful nearest-first order and "grab every power first" are traps. All randomness is seeded; shuffles use a Fisher–Yates `shuffle`, never a random sort comparator.

An edition stores date, weekday, valley, compact wear tiers, round, lanes and village streak. `publicEdition` blanks par, the best route and insight until the day has closed, and `/api/ghosts` returns only the leaderboard while the day is open. Each player's best run lives in one hash per edition keyed by their Reddit ID, with the username for leaderboards and a count of runs. Every finished run is submitted automatically: the server watches current metadata, stats and the day's route hash, scores the route with `walkRoute`, and replaces the stored run only when it is faster, in one Redis transaction.

The scheduler seals the previous date first. It scans the route hash, applies wear and decay, chooses eligible lane names, then advances the edition and credits players in a second transaction. On Monday it opens a new valley with fresh tiers and no lanes, writes the closing day back with its lane names for the archive, appends the valley to the history, and credits the weekly points leader with Pathfinder of the week. Post and naming-thread creation claim their reference before talking to Reddit, and recover a lost response by finding the matching app-authored object.

After a player finishes, the app samples up to 40 other routes, aggregates heat, computes the share of other walkers the player beat, ranks today's top 10 (ties to whoever walked first) and totals the week (100 × par ÷ time per day). The cache refreshes at most every 30 seconds in steady state. The valley uses deterministic villager routes between named landmarks with falling weight as real participation increases.

The preview uses the same map and route engine with synthetic walks. The production bundle handles Reddit requests through relative Devvit APIs. The filename-based standalone is generated separately for local review.
