// BotArena built-in bots — deterministic reference strategies.
//
// THE BOT INTERFACE
// -----------------
// A bot is a plain object { id, name, blurb, bid(state) }.
// bid(state) receives everything the bot is allowed to see and returns one
// hidden integer bid, or null to pass:
//
//   state.orderIndex   1..30, which order this is
//   state.ordersLeft   orders remaining, including this one
//   state.order        { size: 1..5, ceiling: 8..28 }
//   state.cost         3 * size — a valid bid must be ABOVE this
//   state.capacityLeft own remaining capacity (starts at 24 each playing)
//   state.startCapacity 24
//   state.ownScore     own running score in this playing
//   state.seat         1 or 2 (seat 1 wins equal bids)
//   state.playing      1 or 2 (the same orders again, seats swapped)
//   state.seed         the duel seed, as text
//   state.random()     a seeded stream in [0,1): the same numbers on every
//                      replay, so even a "random" bot stays deterministic
//
// A bid counts only if cost < bid <= ceiling and capacityLeft >= size.
// Anything else (or null) simply does not win the order. The lowest valid
// bid wins; the winner earns bid - cost and spends `size` capacity.
//
// To add your own bot: write a bid(state) function like the ones below,
// wrap it with defineBot(id, name, blurb, bidFn) and add it to
// BotArena.BUILT_IN_BOTS. It then appears in the Arena, the leaderboard
// round-robin and the version comparison automatically.

'use strict';

var BotArena = (typeof BotArena !== 'undefined' && BotArena) || {};

// Clamp a wished-for bid into the valid window, or pass when no valid bid
// exists (ceiling at or below cost, or not enough capacity left).
function clampBid(state, wished) {
  if (state.capacityLeft < state.order.size) return null;
  var lowest = state.cost + 1;
  if (lowest > state.order.ceiling) return null;
  return Math.max(lowest, Math.min(state.order.ceiling, Math.round(wished)));
}

BotArena.defineBot = function defineBot(id, name, blurb, bidFn) {
  return { id: id, name: name, blurb: blurb, bid: bidFn };
};

// --- Sprint: bids low to win volume -----------------------------------------
// Almost always the cheapest valid bid: cost + 2, a touch more on big orders
// where the profit per unit would otherwise vanish. Fills its 24 capacity
// fast and dares the opponent to undercut a 1-point margin.
function sprintBid(state) {
  var headroom = state.order.ceiling - state.cost;
  if (headroom < 2) return null;
  // Big orders eat the capacity Sprint lives on: only take them when the
  // ceiling pays for the space, or when the playing is nearly over.
  if (state.order.size >= 4 && headroom < 6 && state.ordersLeft > 8) return null;
  var margin = Math.max(2, Math.ceil(headroom * 0.28));
  return clampBid(state, state.cost + margin);
}

// --- Marge: bids for margin --------------------------------------------------
// Prices every order near its ceiling and only plays when the ceiling leaves
// real profit. Wins few orders, but each one pays. Passes on thin orders so
// capacity survives for the rich ones.
function margeBid(state) {
  var headroom = state.order.ceiling - state.cost;
  if (headroom < 3) return null; // not worth the capacity
  return clampBid(state, state.cost + Math.ceil(headroom * 0.45));
}

// --- Taktik: adapts to remaining capacity and orders left -------------------
// The thinking bot. It compares its remaining capacity with the orders still
// to come: capacity-rich late in a playing means bid low and spend it;
// capacity-poor means hold out for orders with a high ceiling per unit.
// makeTaktikBot builds parameterised versions, which is what the version
// comparison screen puts head to head.
BotArena.makeTaktikBot = function makeTaktikBot(id, name, params) {
  var p = params || {};
  var baseShare = p.baseShare !== undefined ? p.baseShare : 0.26;   // share of headroom asked
  var scarcityGain = p.scarcityGain !== undefined ? p.scarcityGain : 0.34;
  var minDensity = p.minDensity !== undefined ? p.minDensity : 0;   // min ceiling per unit when scarce
  return BotArena.defineBot(id, name,
    'Adapts its price to remaining capacity vs. orders left: spends freely when capacity is plentiful, holds out for rich orders when it runs low.',
    function taktikBid(state) {
      var headroom = state.order.ceiling - state.cost;
      if (headroom < 1) return null;
      // Sustainable pace: 24 capacity over 30 orders is 0.8 units per order.
      // Above that pace capacity is plentiful; below it, every unit counts.
      var pace = state.ordersLeft <= 0 ? 0 : state.capacityLeft / state.ordersLeft;
      var scarcity = Math.max(0, Math.min(1, (1.6 - pace) / 1.6));
      // Scarce capacity is only spent on orders that pay per unit.
      var density = state.order.ceiling / state.order.size;
      if (scarcity > 0.45 && density < 4.2 + minDensity) return null;
      var share = baseShare + scarcityGain * scarcity;
      // Last orders with capacity to burn: drop toward cost + 1.
      if (state.ordersLeft <= 3 && state.capacityLeft >= state.order.size * 2) share = 0.08;
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * share)));
    });
};

// --- Zufall-fix: seeded pseudo-random ----------------------------------------
// "Fixed random": draws its bid from state.random(), the engine's seeded
// stream, so the same seed always produces the same bids. Sometimes passes,
// sometimes bids anywhere in the valid window. The chaos baseline every
// serious bot must beat.
function zufallFixBid(state) {
  if (state.capacityLeft < state.order.size) return null;
  var lowest = state.cost + 1;
  if (lowest > state.order.ceiling) return null;
  if (state.random() < 0.14) return null; // the occasional shrug
  return lowest + Math.floor(state.random() * (state.order.ceiling - lowest + 1));
}

// --- Endspurt: hoards early, sprints late ------------------------------------
// Passes on mediocre orders while capacity is precious, then spends whatever
// is left in the final third at near-cost prices. The mirror image of Sprint.
function endspurtBid(state) {
  var headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  var late = state.ordersLeft <= 10;
  if (!late && headroom < 5) return null; // wait for a richer order
  if (late) return clampBid(state, state.cost + 1 + (state.order.size >= 4 ? 1 : 0));
  return clampBid(state, state.cost + Math.ceil(headroom * 0.55));
}

BotArena.BUILT_IN_BOTS = [
  BotArena.defineBot('sprint', 'Sprint',
    'Bids low to win volume: a slim margin over cost on almost every order, skipping only big orders whose ceiling does not pay for the capacity.',
    sprintBid),
  BotArena.defineBot('marge', 'Marge',
    'Bids for margin: prices near the ceiling, passes on thin orders, wins few orders but each one pays.',
    margeBid),
  BotArena.makeTaktikBot('taktik', 'Taktik', {}),
  BotArena.defineBot('zufall-fix', 'Zufall-fix',
    'Seeded pseudo-random: bids anywhere in the valid window from the engine\u2019s seeded stream — same seed, same bids, every time.',
    zufallFixBid),
  BotArena.defineBot('endspurt', 'Endspurt',
    'Hoards capacity early, passing on mediocre orders, then spends everything left in the final third at near-cost prices.',
    endspurtBid)
];

// Versioned bots for the comparison screen: two tunings of Taktik, plus a
// sharper Sprint and a greedier Marge, so "did my change help?" has an answer.
BotArena.BOT_VERSIONS = [
  BotArena.makeTaktikBot('taktik-v1', 'Taktik v1', { baseShare: 0.30, scarcityGain: 0.38 }),
  BotArena.makeTaktikBot('taktik-v2', 'Taktik v2', { baseShare: 0.20, scarcityGain: 0.34, minDensity: 0.4 }),
  BotArena.defineBot('sprint-v1', 'Sprint v1', 'Sprint as shipped: slim margin over cost, skips big low-ceiling orders early.', sprintBid),
  BotArena.defineBot('sprint-v2', 'Sprint v2', 'Sprint tuned: margin 22% of headroom instead of 28%, and takes big orders from 6 headroom up.',
    function sprintV2Bid(state) {
      var headroom = state.order.ceiling - state.cost;
      if (headroom < 2) return null;
      if (state.order.size >= 4 && headroom < 6 && state.ordersLeft > 8) return null;
      return clampBid(state, state.cost + Math.max(2, Math.ceil(headroom * 0.22)));
    }),
  BotArena.defineBot('marge-v1', 'Marge v1', 'Marge as shipped: 45% of the headroom, passes below 3 headroom.', margeBid),
  BotArena.defineBot('marge-v2', 'Marge v2', 'Marge tuned: 40% of the headroom and plays from 3 headroom up — trades a little margin for more wins.',
    function margeV2Bid(state) {
      var headroom = state.order.ceiling - state.cost;
      if (headroom < 3) return null;
      return clampBid(state, state.cost + Math.ceil(headroom * 0.40));
    })
];

BotArena.botById = function botById(id) {
  var all = BotArena.BUILT_IN_BOTS.concat(BotArena.BOT_VERSIONS);
  for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
  return null;
};

if (typeof module !== 'undefined' && module.exports) module.exports = BotArena;
