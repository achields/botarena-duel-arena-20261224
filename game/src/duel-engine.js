// BotArena duel engine — sealed-bid delivery orders, exactly as the brief lays out.
//
// The discipline:
//   * A duel has exactly 30 delivery orders. Each order needs 1..5 capacity
//     units and pays at most 8..28 points (its price ceiling).
//   * Each bot starts each playing with 24 capacity units. Cost is 3 points
//     per capacity unit, so an order of size s costs the winner 3*s.
//   * On every order both bots see the order size, the price ceiling and
//     their own remaining capacity, and each submits one hidden integer bid,
//     or passes (returns null).
//   * A bid is valid only if it is above the bot's cost, not above the price
//     ceiling, and the bot has enough capacity left.
//   * The lowest valid bid wins the order. On equal bids the fixed seat
//     priority decides: SEAT 1 wins ties (shown in the app, never changes).
//   * The winner spends the capacity and earns its own bid minus its cost.
//     An order with no valid bid goes to nobody.
//   * Every order sequence is played twice with the seats swapped (capacity
//     reset to 24 for the second playing). The higher total score over both
//     playings wins the duel; equal totals are a draw.
//
// Determinism: the order sequence comes only from the seed, every bot is a
// deterministic function of the visible state (the engine hands each bot a
// seeded random() stream), so the same seed and the same two bots always
// produce exactly the same duel log — and the same log hash.

'use strict';

var BotArena = (typeof BotArena !== 'undefined' && BotArena) || {};

BotArena.RULES = {
  ordersPerDuel: 30,
  minOrderSize: 1,
  maxOrderSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  startCapacity: 24,
  costPerUnit: 3,
  playings: 2, // the same order sequence, seats swapped
  tiePrioritySeat: 1 // fixed: seat 1 wins equal bids
};

// --- seeded randomness -------------------------------------------------------
// xmur3 string hash -> mulberry32 stream. Small, stable across browsers and
// Node, and good enough for order sequences and the Zufall-fix bot.

function xmur3(str) {
  var h = 1779033703 ^ str.length;
  for (var i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return function () {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

BotArena.seededRandom = function seededRandom(seedText) {
  return mulberry32(xmur3(String(seedText))());
};

// The 30 orders for a seed: size 1..5, ceiling 8..28, nothing else.
BotArena.generateOrders = function generateOrders(seed) {
  var rnd = BotArena.seededRandom('botarena-orders:' + seed);
  var orders = [];
  for (var i = 0; i < BotArena.RULES.ordersPerDuel; i++) {
    orders.push({
      index: i + 1,
      size: BotArena.RULES.minOrderSize +
        Math.floor(rnd() * (BotArena.RULES.maxOrderSize - BotArena.RULES.minOrderSize + 1)),
      ceiling: BotArena.RULES.minCeiling +
        Math.floor(rnd() * (BotArena.RULES.maxCeiling - BotArena.RULES.minCeiling + 1))
    });
  }
  return orders;
};

// --- bid validation ----------------------------------------------------------
// Returns { valid, problem } where problem explains, in plain words, why a
// bid does not count. A pass (null/undefined) is not a bid at all.

BotArena.validateBid = function validateBid(bid, order, capacityLeft) {
  var cost = BotArena.RULES.costPerUnit * order.size;
  if (bid === null || bid === undefined) return { valid: false, problem: 'pass' };
  if (typeof bid !== 'number' || !isFinite(bid) || Math.floor(bid) !== bid) {
    return { valid: false, problem: 'not an integer bid' };
  }
  if (capacityLeft < order.size) {
    return { valid: false, problem: 'only ' + capacityLeft + ' capacity left, order needs ' + order.size };
  }
  if (bid <= cost) {
    return { valid: false, problem: 'bid ' + bid + ' is not above cost ' + cost };
  }
  if (bid > order.ceiling) {
    return { valid: false, problem: 'bid ' + bid + ' is above the ceiling ' + order.ceiling };
  }
  return { valid: true, problem: null };
};

// Why an order ended the way it did — the sentence the replay screen shows.
function explainRound(order, bid1, check1, bid2, check2, winnerSeat, name1, name2) {
  var cost = BotArena.RULES.costPerUnit * order.size;
  if (winnerSeat === 0) {
    if (order.ceiling <= cost) {
      return 'Nobody can win this order: ceiling ' + order.ceiling +
        ' is not above the cost ' + cost + ' (3 × ' + order.size + '), so no bid can be valid.';
    }
    var parts = [];
    parts.push(name1 + ': ' + (check1.problem === 'pass' ? 'passed' : check1.problem));
    parts.push(name2 + ': ' + (check2.problem === 'pass' ? 'passed' : check2.problem));
    return 'No valid bid — the order goes to nobody. ' + parts.join('; ') + '.';
  }
  var winName = winnerSeat === 1 ? name1 : name2;
  var loseName = winnerSeat === 1 ? name2 : name1;
  var winBid = winnerSeat === 1 ? bid1 : bid2;
  var loseBid = winnerSeat === 1 ? bid2 : bid1;
  var loseCheck = winnerSeat === 1 ? check2 : check1;
  var profit = winBid - cost;
  if (!loseCheck.valid) {
    return winName + ' made the only valid bid (' + winBid + '); ' + loseName + ' ' +
      (loseCheck.problem === 'pass' ? 'passed' : 'bid invalidly — ' + loseCheck.problem) +
      '. Profit ' + winBid + ' − cost ' + cost + ' = +' + profit + '.';
  }
  if (winBid === loseBid) {
    return 'Equal bids at ' + winBid + ' — fixed seat priority decides, and seat 1 (' +
      winName + ') wins ties. Profit ' + winBid + ' − cost ' + cost + ' = +' + profit + '.';
  }
  return winName + ' bid lower (' + winBid + ' < ' + loseBid + '), so the sealed bid wins. ' +
    'Profit ' + winBid + ' − cost ' + cost + ' = +' + profit + '.';
}

// --- one playing of the order sequence ---------------------------------------
// seat1Bot / seat2Bot are bot objects { id, name, bid(state) }.
// state is everything a bot may see: the order, its own capacity and score,
// how many orders remain (including this one), its seat, which playing this
// is, and a seeded random() that is identical on every replay.

function playSequence(orders, seat1Bot, seat2Bot, seed, playingNumber) {
  var R = BotArena.RULES;
  var bots = [seat1Bot, seat2Bot];
  var capacity = [R.startCapacity, R.startCapacity];
  var score = [0, 0];
  var won = [0, 0];
  var rounds = [];

  for (var i = 0; i < orders.length; i++) {
    var order = orders[i];
    var cost = R.costPerUnit * order.size;
    var bids = [null, null];
    var checks = [null, null];

    for (var s = 0; s < 2; s++) {
      var bot = bots[s];
      // A private, seeded stream per bot, playing and order: a bot that
      // draws random numbers gets the same numbers on every replay, however
      // often it draws.
      var stream = BotArena.seededRandom(
        'botarena-bot:' + seed + ':' + bot.id + ':playing' + playingNumber + ':order' + order.index);
      var state = {
        orderIndex: order.index,               // 1..30
        ordersLeft: orders.length - i,         // including this order
        order: { size: order.size, ceiling: order.ceiling },
        cost: cost,                            // 3 * size
        capacityLeft: capacity[s],             // own remaining capacity
        startCapacity: R.startCapacity,
        ownScore: score[s],
        seat: s + 1,                           // 1 or 2 (seat 1 wins ties)
        playing: playingNumber,                // 1 or 2 (seats swap in 2)
        seed: String(seed),
        random: stream
      };
      var bid = null;
      try { bid = bot.bid(state); } catch (e) { bid = null; }
      bids[s] = (bid === undefined ? null : bid);
      checks[s] = BotArena.validateBid(bids[s], order, capacity[s]);
    }

    var winnerSeat = 0;
    if (checks[0].valid && checks[1].valid) {
      if (bids[0] < bids[1]) winnerSeat = 1;
      else if (bids[1] < bids[0]) winnerSeat = 2;
      else winnerSeat = R.tiePrioritySeat; // equal bids: seat 1
    } else if (checks[0].valid) winnerSeat = 1;
    else if (checks[1].valid) winnerSeat = 2;

    var profit = 0;
    if (winnerSeat !== 0) {
      profit = bids[winnerSeat - 1] - cost;
      capacity[winnerSeat - 1] -= order.size;
      score[winnerSeat - 1] += profit;
      won[winnerSeat - 1] += 1;
    }

    rounds.push({
      order: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: cost,
      bids: { seat1: bids[0], seat2: bids[1] },
      valid: { seat1: checks[0].valid, seat2: checks[1].valid },
      problems: { seat1: checks[0].problem, seat2: checks[1].problem },
      winnerSeat: winnerSeat, // 0 = nobody, 1 = seat 1, 2 = seat 2
      winnerBotId: winnerSeat === 0 ? null : bots[winnerSeat - 1].id,
      profit: profit,
      capacityAfter: { seat1: capacity[0], seat2: capacity[1] },
      scoreAfter: { seat1: score[0], seat2: score[1] },
      why: explainRound(order, bids[0], checks[0], bids[1], checks[1],
        winnerSeat, seat1Bot.name, seat2Bot.name)
    });
  }

  return {
    playing: playingNumber,
    seats: [seat1Bot.id, seat2Bot.id],
    seatNames: [seat1Bot.name, seat2Bot.name],
    rounds: rounds,
    score: { seat1: score[0], seat2: score[1] },
    ordersWon: { seat1: won[0], seat2: won[1] },
    capacityLeft: { seat1: capacity[0], seat2: capacity[1] }
  };
}

// --- a full duel --------------------------------------------------------------
// runDuel(botA, botB, seed): the 30 orders from the seed, played twice —
// botA in seat 1 first, then the seats swap. Totals decide; equal is a draw.
// The returned log is plain JSON data: it is what export/import moves around
// and what the hash is taken over.

BotArena.runDuel = function runDuel(botA, botB, seed) {
  var orders = BotArena.generateOrders(seed);
  var playing1 = playSequence(orders, botA, botB, seed, 1);
  var playing2 = playSequence(orders, botB, botA, seed, 2); // seats swapped

  var totalA = playing1.score.seat1 + playing2.score.seat2;
  var totalB = playing1.score.seat2 + playing2.score.seat1;
  var log = {
    app: 'BotArena',
    logVersion: 1,
    discipline: 'sealed-bid delivery orders',
    seed: String(seed),
    rules: {
      orders: BotArena.RULES.ordersPerDuel,
      startCapacity: BotArena.RULES.startCapacity,
      costPerUnit: BotArena.RULES.costPerUnit,
      tiePriority: 'seat 1 wins equal bids',
      playings: 'the same 30 orders twice, seats swapped, capacity reset to 24'
    },
    bots: [
      { id: botA.id, name: botA.name },
      { id: botB.id, name: botB.name }
    ],
    orders: orders,
    playings: [playing1, playing2],
    totals: { botA: totalA, botB: totalB },
    winnerBotId: totalA > totalB ? botA.id : (totalB > totalA ? botB.id : null),
    result: totalA > totalB ? botA.name + ' wins ' + totalA + ' : ' + totalB
      : (totalB > totalA ? botB.name + ' wins ' + totalB + ' : ' + totalA
        : 'Draw ' + totalA + ' : ' + totalB)
  };
  log.hash = BotArena.hashDuelLog(log);
  return log;
};

// Short hash of a duel log (cyrb53 over the canonical JSON, hash field left
// out). Same seed + same bots -> same log -> same hash, on any machine.
BotArena.hashDuelLog = function hashDuelLog(log) {
  var copy = {};
  for (var k in log) if (k !== 'hash') copy[k] = log[k];
  var text = JSON.stringify(copy);
  var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (var i = 0; i < text.length; i++) {
    var ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  var hex = (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  return hex.slice(0, 12);
};

if (typeof module !== 'undefined' && module.exports) module.exports = BotArena;
