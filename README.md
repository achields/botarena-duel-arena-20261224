# BotArena — replayable bot duels

Watch sealed-bid delivery duels, replay any loss move by move from its seed, and compare two bot versions on identical orders. Determinism is checked live in the replay screen and by export/import hash verification.

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/achields/botarena-duel-arena-20261224/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/achields/botarena-duel-arena-20261224/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entry for the Make.fun bounty "Build BotArena: a replayable duel arena for
autonomous bots":
https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

BotArena is a complete static browser app in which autonomous bot strategies
compete in replayable duels. Developers use it to watch a duel move by move,
replay a loss from its seed, and compare two versions of their own bot on
identical tasks.

## How to open the app

Open `game/index.html` in desktop Chrome — that is all. It runs from its own
files with no network request, no build step, no sign-in and no assets.
(Alternatively run `node serve.ts` and visit the printed localhost address.)

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each order needs **1–5 capacity
  units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts with **24 capacity units**. Cost is **3 points per unit**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity. Each submits one **hidden integer bid**, or passes.
- A bid is valid only if it is **above the bot's cost** (3 × size), **not
  above the ceiling**, and the bot has **enough capacity** left.
- The **lowest valid bid wins** the order. On equal bids the fixed seat
  priority decides: **seat 1 wins ties** (shown on every bot card).
- The winner spends the capacity and earns **its own bid minus its cost**.
  An order with no valid bid goes to nobody.
- Every order sequence is played **twice with the seats swapped** (capacity
  reset to 24 for the second playing). The higher total score wins the duel;
  equal totals are a draw.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play the duel
   order by order (play, pause, step forward and back) with both bids, the
   winner, capacity left and running score visible, plus the full 60-order
   log and a strip of all 30 orders in both playings.
2. **Replay** — open any finished duel from its seed (or from the session
   history, e.g. to replay a loss) and step through every order with a slider;
   each step shows *why* the order was won or lost. The seed and a short hash
   of the duel log are shown large, and the screen re-runs the duel on the
   spot to prove the hash reproduces.
3. **Leaderboard** — round-robin of all built-in bots: each pair meets twice,
   once in each seat order, with wins, draws, losses, league points
   (3 per win, 1 per draw) and average score. Click any duel to replay it.
4. **Version comparison** — run bot version X and version Y against the same
   three opponents (Sprint, Marge, Zufall-fix) on the same seeds; see the
   score difference per opponent and the list of orders where the result
   changed.
5. **Developer page** — the bot interface, how to add a bot, the built-in
   roster, and JSON export/import of a full duel log (import recomputes the
   hash and rejects an edited log).

## Built-in bots (deterministic)

- **Sprint** — bids low to win volume: a slim margin over cost on almost
  every order, skipping only big orders whose ceiling does not pay for the
  capacity.
- **Marge** — bids for margin: prices at 45% of the headroom above cost,
  passes on thin orders, wins fewer orders but each one pays.
- **Taktik** — adapts to remaining capacity and orders left: spends freely
  when capacity is plentiful for the orders remaining, holds out for rich
  orders when it runs low.
- **Zufall-fix** — seeded pseudo-random: bids anywhere in the valid window
  from the engine's seeded stream, so the same seed always produces the
  same bids.
- **Endspurt** — hoards capacity early, then spends everything left in the
  final third at near-cost prices.

Versioned tunings (Taktik v1/v2, Sprint v1/v2, Marge v1/v2) ship alongside
for the comparison screen.

## Determinism

The order sequence comes only from the seed, and every bot is a deterministic
function of the visible state (the engine hands each bot a seeded
`state.random()` stream). The same seed and the same two bots therefore
always produce exactly the same duel log — and the same 12-character log
hash, shown on the Arena and Replay screens and stored in every export.

## The bot interface

A bot is a JavaScript function that receives the visible state and returns
one hidden integer bid, or `null` to pass:

```js
BotArena.defineBot('my-bot', 'MyBot',
  'What it does, in one line.',
  function myBid(state) {
    // state.order        { size: 1..5, ceiling: 8..28 }
    // state.cost         3 * size (a valid bid must be ABOVE this)
    // state.capacityLeft own remaining capacity (starts at 24)
    // state.ordersLeft   orders remaining, including this one
    // state.orderIndex   1..30
    // state.seat         1 or 2 (seat 1 wins equal bids)
    // state.playing      1 or 2 (same orders again, seats swapped)
    // state.ownScore     own running score in this playing
    // state.seed         the duel seed, as text
    // state.random()     seeded stream in [0,1), same on every replay
    if (state.capacityLeft < state.order.size) return null;
    var headroom = state.order.ceiling - state.cost;
    if (headroom < 2) return null;               // pass
    return state.cost + Math.ceil(headroom * 0.35);
  });
```

A bid counts only if `cost < bid <= ceiling` and the bot has capacity left.
Bots never see the opponent's bid, capacity or score — the bid is sealed.

## How to add a bot

1. Write a `bid(state)` function in `game/src/bots.js` (copy Taktik).
2. Wrap it with `defineBot(id, name, blurb, bidFn)` and add it to
   `BUILT_IN_BOTS` — or to `BOT_VERSIONS` if it is a tuning of an existing
   bot for the comparison screen.
3. Reload the page: it appears in the Arena, the leaderboard round-robin and
   the version comparison automatically. Keep it deterministic — use
   `state.random()`, never `Math.random()` — or replays will not reproduce.

## Duel log export / import

On the Developer page, export the current duel as JSON (seed, both bots, all
30 orders, both playings round by round with the reason for every result,
totals and the log hash), download it as a file, or paste/import a log from
elsewhere. Import validates the shape and recomputes the hash; a log whose
contents do not match its hash is rejected, so an imported replay is
provably the duel that was exported.

## Layout

- `game/` the app: `index.html`, `style.css`, and `src/duel-engine.js`
  (rules, seeded orders, `runDuel`, log hash), `src/bots.js` (the bot
  interface and the built-in roster), `src/duel-log-export-import.js`
  (JSON export/import), `src/main.js` (the five screens)
- `main.ts` copies `game/` and `screenshots/` to the output directory and
  writes `dossier.json` via the kit library in `vendor/makefun-game.ts`,
  copied unchanged
- `screenshots/` four real captures of the running app at 1280×800
  (live duel, replay, leaderboard, version comparison)
- `serve.ts` a tiny localhost server for play-testing
- `shots.json` the screenshot presets (`?shot=arena|replay|leaderboard|versions`)

No third-party libraries are used; everything is original code in this
repository.

## License

MIT — see `LICENSE`.
