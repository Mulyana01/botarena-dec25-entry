# BotArena — Replayable Duel Arena for Autonomous Bots

[![Bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![Rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Mulyana01/botarena-dec25-entry/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![Reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Mulyana01/botarena-dec25-entry/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A static, fully offline browser app where autonomous bots duel in sealed-bid
delivery auctions. Deterministic from a seed, replayable order by order,
with a short duel-log hash displayed in large type as proof.

## Open the app

- Serve locally: `node serve.ts`, then open http://localhost:8080
- Or open `game/index.html` directly in a desktop browser (no network, no build step).
- Hand-in entrypoint: `node main.ts` writes `game/`, `screenshots/` and
  `dossier.json` to `/output` (locally: `MAKEFUN_OUTPUT_DIR=out node main.ts`).

## Rules

- A duel is 30 delivery orders, played twice; seats swap for the second playing.
- Each order needs 1–5 capacity units and has a ceiling of 8–28 points.
  Each bot starts every playing with 24 capacity units.
- Both bots see the order size, ceiling and their own remaining capacity,
  then submit a hidden integer bid or pass.
- A valid bid is above the delivery cost (3 points/unit), at or below the
  ceiling, and within remaining capacity. The lowest valid bid wins;
  **Seat 1 wins ties**. The winner spends capacity and earns `bid − cost`.
  No valid bid = order unclaimed. Higher combined total wins; equal = draw.

## Screens

1. **Arena** — pick Bot A, Bot B and a seed; play/pause/step forward/back
   (Space and arrow keys work too) with both bids, winner, capacity and
   scores visible, plus a running order log.
2. **Replay** — rebuild a finished duel from its seed alone and step through
   it with a plain-English explanation of why each order was won or lost.
   Seed + log hash are shown large; a matching hash proves an exact replay.
3. **Leaderboard** — round-robin of all built-in bots (each duel already
   plays both seat assignments), W/D/L, league points 3/1, average score.
4. **Compare versions** — version X vs version Y against the same 3 opponents
   (Sprint, Marge, Zufall-fix) on the same seed: per-opponent totals, overall
   delta, and every order whose outcome changed.
5. **Developer** — the bot interface, a register-your-own-bot sandbox, and
   full duel-log JSON export/import (import re-computes the hash).

## Built-in bots

- **Sprint** — volume hunter: minimum profitable bid on everything it can carry.
- **Marge** — margin keeper: passes thin orders, bids for profit on rich ones.
- **Taktik** — adaptive: prices scarce remaining capacity against orders left.
- **Zufall-fix** — seeded dice: deterministic "random" bids, replayable forever.
- Tuned **v2** variants of Sprint/Marge/Taktik power the comparison screen.

## Bot interface — add your own bot

A bot is one JavaScript function. It receives only what it may see and
returns an integer bid, or `null` to pass:

```js
function decideBid(visible) {
  // visible = {
  //   orderNumber, ordersRemainingAfterThis,
  //   orderSizeUnits (1-5), ceilingPoints (8-28),
  //   costPointsPerUnit (3), deliveryCostPoints,
  //   ownCapacityLeftUnits (starts 24), ownScorePoints,
  //   seat (1 or 2), tiePrioritySeat (1)
  // }
  if (visible.ownCapacityLeftUnits < visible.orderSizeUnits) return null;
  return visible.deliveryCostPoints + 1; // minimum profitable bid
}
```

Two ways to add a bot:

- **In the app:** Developer screen → edit the function → *Register MyBot* →
  pick MyBot in the Arena.
- **In code:** add an entry to `game/src/built-in-bot-strategies.js` with
  `id`, `name`, `tagline` and `createDecideBid(duelSeed, seat, playingNumber)`
  returning your `decideBid(visibleState)`. Keep it deterministic (seed any
  randomness from `duelSeed`, like Zufall-fix) so replays stay exact.

## Source layout

- `game/src/sealed-bid-duel-engine.js` — rules, order generation, playings,
  bid validity, step explanations.
- `game/src/built-in-bot-strategies.js` — Sprint, Marge, Taktik, Zufall-fix + v2s.
- `game/src/duel-log-hash-export-import.js` — log hash, JSON export/import,
  round-robin leaderboard, version comparison.
- `game/src/arena-screens-and-controls.js` — the five screens and transport.
- `game/src/arena-visual-style.css` — visual style.
- `vendor/makefun-game.ts` — vendored make.fun dossier library (unmodified).

## Screenshots

`screenshots/` holds four real captures of the running app (1280px wide):
live arena duel, replay at a specific order, leaderboard, and version
comparison. They are staged deterministically via
`?shot=arena|replay|leaderboard|compare&seed=<seed>` (see `shots.json`).

MIT licensed. No network requests; everything runs locally.
