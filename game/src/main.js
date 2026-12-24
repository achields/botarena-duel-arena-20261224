// BotArena app — five screens, all driven by the real duel engine
// (duel-engine.js) and the built-in bots (bots.js). Nothing here invents a
// result: the Arena, Replay, Leaderboard and Version comparison all render
// logs that runDuel actually produced, and export/import moves those logs
// as JSON (duel-log-export-import.js).

'use strict';

var BA = BotArena;
var $ = function (id) { return document.getElementById(id); };
var esc = function (s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

// ---------------------------------------------------------------- screens
function showScreen(name) {
  document.querySelectorAll('.tab').forEach(function (t) {
    t.classList.toggle('active', t.dataset.screen === name);
  });
  document.querySelectorAll('.screen').forEach(function (s) {
    s.classList.toggle('active', s.id === 'screen-' + name);
  });
}
document.querySelectorAll('.tab').forEach(function (t) {
  t.addEventListener('click', function () { showScreen(t.dataset.screen); });
});

function fillBotSelect(select, bots, chosenId) {
  select.innerHTML = bots.map(function (b) {
    return '<option value="' + b.id + '"' + (b.id === chosenId ? ' selected' : '') + '>' +
      esc(b.name) + '</option>';
  }).join('');
}

// ------------------------------------------------------------ duel state
// A viewer walks a finished log: position 0 = before order 1,
// 1..30 = playing 1, 31..60 = playing 2 (seats swapped), 60 = duel over.
var duelHistory = []; // finished duels this session, newest first

function rememberDuel(log) {
  for (var i = 0; i < duelHistory.length; i++) {
    if (duelHistory[i].hash === log.hash) return;
  }
  duelHistory.unshift(log);
  if (duelHistory.length > 12) duelHistory.pop();
  renderHistory();
}

function roundAt(log, pos) { // pos 1..60 -> { playing, round }
  var p = pos <= 30 ? 0 : 1;
  return { playing: log.playings[p], round: log.playings[p].rounds[(pos - 1) % 30] };
}

// Scores/capacity as they stand after `pos` orders, from bot A's viewpoint.
function stateAfter(log, pos) {
  var a = { score: 0, capacity: 24, won: 0 }, b = { score: 0, capacity: 24, won: 0 };
  if (pos === 0) return { a: a, b: b, totalA: 0, totalB: 0 };
  var done1 = Math.min(pos, 30), done2 = Math.max(0, pos - 30);
  var p1 = log.playings[0], p2 = log.playings[1];
  var r1 = p1.rounds[done1 - 1];
  var totalA = r1.scoreAfter.seat1, totalB = r1.scoreAfter.seat2;
  var cur = r1, curPlaying = p1;
  if (done2 > 0) {
    cur = p2.rounds[done2 - 1]; curPlaying = p2;
    totalA = p1.score.seat1 + cur.scoreAfter.seat2; // bot A sits in seat 2 now
    totalB = p1.score.seat2 + cur.scoreAfter.seat1;
  }
  var seatOfA = curPlaying.seats[0] === log.bots[0].id ? 1 : 2;
  var pick = function (obj, seat) { return seat === 1 ? obj.seat1 : obj.seat2; };
  a.score = pick(cur.scoreAfter, seatOfA);
  b.score = pick(cur.scoreAfter, 3 - seatOfA);
  a.capacity = pick(cur.capacityAfter, seatOfA);
  b.capacity = pick(cur.capacityAfter, 3 - seatOfA);
  for (var i = 0; i < pos; i++) {
    var rr = roundAt(log, i + 1).round;
    if (rr.winnerBotId === log.bots[0].id) a.won++;
    else if (rr.winnerBotId === log.bots[1].id) b.won++;
  }
  return { a: a, b: b, totalA: totalA, totalB: totalB, seatOfA: seatOfA };
}

function capacityBar(left) {
  var cells = '';
  for (var i = 0; i < 24; i++) cells += '<i class="' + (i < left ? 'full' : '') + '"></i>';
  return '<div class="capacity-bar" aria-label="capacity ' + left + ' of 24">' + cells + '</div>';
}

function bidBubble(round, seat) {
  if (!round) return '<div class="bid-bubble"><span class="pass">sealed bid…</span></div>';
  var bid = seat === 1 ? round.bids.seat1 : round.bids.seat2;
  var valid = seat === 1 ? round.valid.seat1 : round.valid.seat2;
  var problem = seat === 1 ? round.problems.seat1 : round.problems.seat2;
  if (bid === null) return '<div class="bid-bubble"><span class="pass">PASS</span></div>';
  if (!valid) {
    return '<div class="bid-bubble">bid <b>' + bid + '</b> <span class="invalid">invalid — ' +
      esc(problem) + '</span></div>';
  }
  var won = round.winnerSeat === seat;
  return '<div class="bid-bubble">bid <b>' + bid + '</b> ' +
    (won ? '<span class="win-a-text">wins the order</span>' : '<span class="muted">valid, but beaten</span>') +
    '</div>';
}

function botCard(log, side, pos, round, st) {
  var bot = log.bots[side === 'a' ? 0 : 1];
  var mine = side === 'a' ? st.a : st.b;
  var seat = pos === 0 ? (side === 'a' ? 1 : 2)
    : (side === 'a' ? st.seatOfA : 3 - st.seatOfA);
  var isWinner = round && round.winnerBotId === bot.id;
  var isLoser = round && round.winnerSeat !== 0 && !isWinner;
  return '<div class="bot-card side-' + side + (isWinner ? ' winner' : '') + (isLoser ? ' loser' : '') + '">' +
    (isWinner ? '<span class="profit-badge">+' + round.profit + '</span>' : '') +
    '<div class="bot-name">' + esc(bot.name) +
    '<span class="seat-badge' + (seat === 1 ? ' priority' : '') + '">SEAT ' + seat +
    (seat === 1 ? ' · WINS TIES' : '') + '</span></div>' +
    '<div class="bot-score">' + mine.score + '</div>' +
    '<div class="bot-sub">points this playing · ' + mine.won + ' orders won in the duel</div>' +
    capacityBar(mine.capacity) +
    '<div class="bot-sub">capacity ' + mine.capacity + ' / 24</div>' +
    bidBubble(round, seat) +
    '</div>';
}

// The stage both Arena and Replay render: bot A | current order | bot B.
function renderDuelStage(el, log, pos) {
  var st = stateAfter(log, pos);
  var at = pos > 0 ? roundAt(log, pos) : null;
  var round = at ? at.round : null;
  var nextOrder = pos < 60 ? log.orders[pos % 30] : null;
  var shown = round || nextOrder;
  var playingNo = pos <= 30 ? 1 : 2;
  var pips = '';
  for (var i = 1; i <= 5; i++) pips += '<i class="' + (shown && i <= shown.size ? 'on' : '') + '"></i>';
  var orderCard = '<div class="order-card">' +
    '<div class="playing-label">PLAYING ' + playingNo + ' OF 2' +
    (playingNo === 2 ? ' · SEATS SWAPPED' : '') + '</div>' +
    '<div class="order-no">' + (pos === 60 ? 'Duel over' : 'Order ' + (round ? round.order : shown.index) + ' / 30') + '</div>' +
    '<div class="size-pips">' + pips + '</div>' +
    '<div class="order-facts">' +
    '<div><b>' + shown.size + '</b><span>SIZE</span></div>' +
    '<div><b>' + shown.ceiling + '</b><span>CEILING</span></div>' +
    '<div><b>' + 3 * shown.size + '</b><span>COST 3×' + shown.size + '</span></div>' +
    '</div>' +
    '<div class="duel-total">Duel total&nbsp; <span class="a">' + st.totalA + '</span> : ' +
    '<span class="b">' + st.totalB + '</span></div>' +
    '<div class="bot-sub">' + (pos === 60 ? esc(log.result)
      : 'lowest valid bid wins · seat 1 wins ties') + '</div>' +
    '</div>';
  el.innerHTML = '<div class="stage">' +
    botCard(log, 'a', pos, round, st) + orderCard + botCard(log, 'b', pos, round, st) +
    '</div>';
}

function renderWhy(el, log, pos) {
  if (pos === 0) {
    el.innerHTML = '<strong>Ready.</strong> ' + esc(log.bots[0].name) + ' starts in seat 1, ' +
      esc(log.bots[1].name) + ' in seat 2. Step forward to reveal the sealed bids order by order; ' +
      'after order 30 the seats swap and the same 30 orders are played again.';
    return;
  }
  var at = roundAt(log, pos);
  el.innerHTML = '<strong>Playing ' + at.playing.playing + ', order ' + at.round.order + ' — why:</strong> ' +
    esc(at.round.why) +
    (pos === 60 ? ' <strong>' + esc(log.result) + '.</strong>' : '');
}

function renderOrderStrip(el, log, pos, onJump) {
  var html = '';
  for (var p = 0; p < 2; p++) {
    html += '<div class="strip-row"><span class="strip-label">PLAYING ' + (p + 1) +
      (p === 1 ? ' (swapped)' : '') + '</span><span class="strip-chips">';
    for (var i = 0; i < 30; i++) {
      var r = log.playings[p].rounds[i];
      var at = p * 30 + i + 1;
      var cls = r.winnerBotId === log.bots[0].id ? 'win-a'
        : r.winnerBotId === log.bots[1].id ? 'win-b' : 'win-none';
      if (at > pos) cls += ' future';
      if (at === pos) cls += ' current';
      html += '<span class="chip ' + cls + '" data-pos="' + at + '" title="Order ' + r.order +
        ': size ' + r.size + ', ceiling ' + r.ceiling + '">' + r.size + '/' + r.ceiling + '</span>';
    }
    html += '</span></div>';
  }
  el.innerHTML = html;
  el.querySelectorAll('.chip').forEach(function (chip) {
    chip.addEventListener('click', function () { onJump(Number(chip.dataset.pos)); });
  });
}

function renderDuelLog(el, log, pos, onJump) {
  var rows = '';
  for (var p = 0; p < 2; p++) {
    var pl = log.playings[p];
    rows += '<tr><td colspan="6" class="muted"><strong>Playing ' + pl.playing + '</strong> — seat 1: ' +
      esc(pl.seatNames[0]) + ' · seat 2: ' + esc(pl.seatNames[1]) +
      (p === 1 ? ' (seats swapped, capacity reset to 24)' : '') + '</td></tr>';
    for (var i = 0; i < 30; i++) {
      var r = pl.rounds[i], at = p * 30 + i + 1;
      var winner = r.winnerSeat === 0 ? '<span class="none-text">nobody</span>'
        : '<span class="' + (r.winnerBotId === log.bots[0].id ? 'win-a-text' : 'win-b-text') + '">' +
          esc(r.winnerBotId === log.bots[0].id ? log.bots[0].name : log.bots[1].name) +
          ' +' + r.profit + '</span>';
      var bidText = function (bid, valid) {
        return bid === null ? 'pass' : (valid ? String(bid) : bid + ' ✗');
      };
      rows += '<tr class="clickable' + (at === pos ? ' current' : '') + '" data-pos="' + at + '">' +
        '<td>' + r.order + '</td><td>' + r.size + ' / ' + r.ceiling + '</td>' +
        '<td>' + bidText(r.bids.seat1, r.valid.seat1) + '</td>' +
        '<td>' + bidText(r.bids.seat2, r.valid.seat2) + '</td>' +
        '<td>' + winner + '</td>' +
        '<td>' + r.scoreAfter.seat1 + ' : ' + r.scoreAfter.seat2 + '</td></tr>';
    }
  }
  el.innerHTML = '<table><thead><tr><th>#</th><th>size/ceil</th><th>seat 1 bid</th>' +
    '<th>seat 2 bid</th><th>winner</th><th>score</th></tr></thead><tbody>' + rows + '</tbody></table>';
  el.querySelectorAll('tr.clickable').forEach(function (tr) {
    tr.addEventListener('click', function () { onJump(Number(tr.dataset.pos)); });
  });
  var cur = el.querySelector('tr.current');
  if (cur) el.scrollTop = Math.max(0, cur.offsetTop - el.clientHeight / 2);
}

// ------------------------------------------------------------------ Arena
var arena = { log: null, pos: 0, timer: null };

function renderArena() {
  var log = arena.log;
  $('arena-seed-show').textContent = log.seed;
  $('arena-hash-show').textContent = log.hash;
  $('arena-result').textContent = arena.pos === 60 ? log.result : '';
  $('arena-progress').textContent = arena.pos === 0 ? 'ready — 60 orders'
    : 'playing ' + (arena.pos <= 30 ? 1 : 2) + ' · order ' + ((arena.pos - 1) % 30 + 1) +
      ' / 30 · step ' + arena.pos + ' / 60';
  renderDuelStage($('arena-stage'), log, arena.pos);
  renderWhy($('arena-why'), log, arena.pos);
  renderOrderStrip($('arena-strip'), log, arena.pos, function (p) { arena.pos = p; renderArena(); });
  renderDuelLog($('arena-log'), log, arena.pos, function (p) { arena.pos = p; renderArena(); });
}

function stopArenaPlayback() {
  if (arena.timer) { clearInterval(arena.timer); arena.timer = null; }
  $('arena-play').textContent = '▶ Play';
}

function startArenaDuel() {
  stopArenaPlayback();
  var a = BA.botById($('arena-bot-a').value);
  var b = BA.botById($('arena-bot-b').value);
  arena.log = BA.runDuel(a, b, $('arena-seed').value.trim() || 'arena-7');
  arena.pos = 0;
  rememberDuel(arena.log);
  renderArena();
}

$('arena-new').addEventListener('click', startArenaDuel);
$('arena-fwd').addEventListener('click', function () {
  stopArenaPlayback();
  if (arena.pos < 60) { arena.pos++; renderArena(); }
});
$('arena-back').addEventListener('click', function () {
  stopArenaPlayback();
  if (arena.pos > 0) { arena.pos--; renderArena(); }
});
$('arena-play').addEventListener('click', function () {
  if (arena.timer) { stopArenaPlayback(); return; }
  if (arena.pos >= 60) arena.pos = 0;
  $('arena-play').textContent = '❚❚ Pause';
  arena.timer = setInterval(function () {
    if (arena.pos >= 60) { stopArenaPlayback(); return; }
    arena.pos++;
    renderArena();
    if (arena.pos >= 60) stopArenaPlayback();
  }, Number($('arena-speed').value));
});
$('arena-speed').addEventListener('change', function () {
  if (arena.timer) { stopArenaPlayback(); $('arena-play').click(); }
});

// ----------------------------------------------------------------- Replay
var replay = { log: null, pos: 0 };

function renderReplay() {
  var log = replay.log;
  $('replay-seed-show').textContent = log.seed;
  $('replay-hash-show').textContent = log.hash;
  $('replay-result').textContent = log.result;
  $('replay-slider').value = replay.pos;
  $('replay-progress').textContent = replay.pos === 0 ? 'before order 1'
    : 'playing ' + (replay.pos <= 30 ? 1 : 2) + ' · order ' + ((replay.pos - 1) % 30 + 1) +
      ' / 30 · step ' + replay.pos + ' / 60';
  renderDuelStage($('replay-stage'), log, replay.pos);
  renderWhy($('replay-why'), log, replay.pos);
  renderOrderStrip($('replay-strip'), log, replay.pos, function (p) { replay.pos = p; renderReplay(); });
  // Prove determinism on the spot: re-run the same seed and bots, compare hashes.
  var a = BA.botById(log.bots[0].id), b = BA.botById(log.bots[1].id);
  if (a && b) {
    var again = BA.runDuel(a, b, log.seed);
    $('replay-determinism').innerHTML = 'Re-running seed <code>' + esc(log.seed) + '</code> with ' +
      esc(log.bots[0].name) + ' vs ' + esc(log.bots[1].name) + ' just now produced hash <code>' +
      again.hash + '</code> — ' + (again.hash === log.hash
        ? '<strong>identical</strong> to this replay. Same seed + same bots = same log.'
        : '<strong>different</strong> (this log was imported from elsewhere).');
  } else {
    $('replay-determinism').textContent =
      'Imported log: its hash was recomputed on import and matched its contents.';
  }
}

function openReplay(log, pos) {
  replay.log = log;
  replay.pos = pos || 0;
  rememberDuel(log);
  renderReplay();
}

$('replay-open').addEventListener('click', function () {
  var a = BA.botById($('replay-bot-a').value);
  var b = BA.botById($('replay-bot-b').value);
  openReplay(BA.runDuel(a, b, $('replay-seed').value.trim() || 'arena-7'), 0);
});
$('replay-fwd').addEventListener('click', function () {
  if (replay.pos < 60) { replay.pos++; renderReplay(); }
});
$('replay-back').addEventListener('click', function () {
  if (replay.pos > 0) { replay.pos--; renderReplay(); }
});
$('replay-slider').addEventListener('input', function () {
  replay.pos = Number($('replay-slider').value);
  renderReplay();
});

function renderHistory() {
  $('replay-history').innerHTML = duelHistory.length === 0
    ? '<p class="muted small">No finished duels yet — run one in the Arena.</p>'
    : duelHistory.map(function (log, i) {
        return '<button data-i="' + i + '"><b>' + esc(log.bots[0].name) + ' vs ' +
          esc(log.bots[1].name) + '</b> — ' + esc(log.result) +
          '<br>seed <span class="mono">' + esc(log.seed) + '</span> · hash <span class="mono">' +
          log.hash + '</span></button>';
      }).join('');
  $('replay-history').querySelectorAll('button').forEach(function (btn) {
    btn.addEventListener('click', function () { openReplay(duelHistory[Number(btn.dataset.i)], 60); });
  });
}

// ------------------------------------------------------------- Leaderboard
// Round-robin: every pair meets twice, once in each seat order (the second
// meeting lists the bots the other way round, so the other bot starts in
// seat 1), each meeting a full duel on its own seed.
function runLeaderboardRoundRobin() {
  var base = $('league-seed').value.trim() || 'league';
  var bots = BA.BUILT_IN_BOTS;
  var table = {};
  bots.forEach(function (b) {
    table[b.id] = { bot: b, played: 0, w: 0, d: 0, l: 0, pts: 0, score: 0 };
  });
  var duels = [], n = 0;
  for (var i = 0; i < bots.length; i++) {
    for (var j = 0; j < bots.length; j++) {
      if (i === j) continue;
      n++;
      var log = BA.runDuel(bots[i], bots[j], base + '-' + n);
      duels.push(log);
      var A = table[bots[i].id], B = table[bots[j].id];
      A.played++; B.played++;
      A.score += log.totals.botA; B.score += log.totals.botB;
      if (log.totals.botA > log.totals.botB) { A.w++; B.l++; A.pts += 3; }
      else if (log.totals.botA < log.totals.botB) { B.w++; A.l++; B.pts += 3; }
      else { A.d++; B.d++; A.pts += 1; B.pts += 1; }
    }
  }
  var rows = Object.keys(table).map(function (k) { return table[k]; })
    .sort(function (x, y) {
      return y.pts - x.pts || (y.score / y.played) - (x.score / x.played);
    });
  $('league-table').innerHTML =
    '<table><thead><tr><th>#</th><th>Bot</th><th>P</th><th>W</th><th>D</th><th>L</th>' +
    '<th>League pts</th><th>Avg score</th></tr></thead><tbody>' +
    rows.map(function (r, idx) {
      return '<tr class="rank-' + (idx + 1) + '"><td><span class="medal">' + (idx + 1) + '</span></td>' +
        '<td><strong>' + esc(r.bot.name) + '</strong></td><td>' + r.played + '</td>' +
        '<td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td>' +
        '<td class="pts">' + r.pts + '</td><td>' + (r.score / r.played).toFixed(1) + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<p class="muted small">' + duels.length + ' duels · seeds ' + esc(base) + '-1 … ' + esc(base) + '-' +
    duels.length + ' · 3 pts per win, 1 per draw · avg score = own duel total per duel. ' +
    'Click any duel to replay it.</p>';
  $('league-duels').innerHTML = '<table><thead><tr><th>Seed</th><th>Duel (seat 1 first)</th>' +
    '<th>Result</th><th>Hash</th></tr></thead><tbody>' +
    duels.map(function (log, idx) {
      return '<tr class="clickable" data-i="' + idx + '"><td>' + esc(log.seed) + '</td>' +
        '<td>' + esc(log.bots[0].name) + ' vs ' + esc(log.bots[1].name) + '</td>' +
        '<td>' + esc(log.result) + '</td><td><code>' + log.hash + '</code></td></tr>';
    }).join('') + '</tbody></table>';
  $('league-duels').querySelectorAll('tr.clickable').forEach(function (tr) {
    tr.addEventListener('click', function () {
      openReplay(duels[Number(tr.dataset.i)], 60);
      showScreen('replay');
    });
  });
  return rows;
}
$('league-run').addEventListener('click', runLeaderboardRoundRobin);

// ------------------------------------------------------- Version comparison
// Version X and version Y each face the same three opponents on the same
// seeds. Because the tasks are identical, the orders whose outcome changed
// are exactly the orders the version change touched.
var VERSION_OPPONENTS = ['sprint', 'marge', 'zufall-fix'];

function compareBotVersions() {
  var x = BA.botById($('version-x').value);
  var y = BA.botById($('version-y').value);
  var seeds = $('version-seeds').value.split(',')
    .map(function (s) { return s.trim(); }).filter(Boolean);
  if (seeds.length === 0) seeds = ['cmp-1'];
  var changed = [];
  var perOpponent = VERSION_OPPONENTS.map(function (oppId) {
    var opp = BA.botById(oppId);
    var agg = { opp: opp, xScore: 0, yScore: 0, oppVsX: 0, oppVsY: 0,
      xW: 0, xD: 0, xL: 0, yW: 0, yD: 0, yL: 0, games: 0 };
    seeds.forEach(function (seed) {
      var logX = BA.runDuel(x, opp, seed);
      var logY = BA.runDuel(y, opp, seed);
      agg.games++;
      agg.xScore += logX.totals.botA; agg.oppVsX += logX.totals.botB;
      agg.yScore += logY.totals.botA; agg.oppVsY += logY.totals.botB;
      var tally = function (log, w, d, l) {
        if (log.totals.botA > log.totals.botB) agg[w]++;
        else if (log.totals.botA < log.totals.botB) agg[l]++;
        else agg[d]++;
      };
      tally(logX, 'xW', 'xD', 'xL');
      tally(logY, 'yW', 'yD', 'yL');
      // Order by order: did the version change who took this order, or the profit?
      for (var p = 0; p < 2; p++) {
        for (var i = 0; i < 30; i++) {
          var rx = logX.playings[p].rounds[i], ry = logY.playings[p].rounds[i];
          var outcome = function (r, selfId) {
            return r.winnerSeat === 0 ? 'nobody'
              : (r.winnerBotId === selfId ? 'self +' + r.profit : 'opponent +' + r.profit);
          };
          var ox = outcome(rx, x.id), oy = outcome(ry, y.id);
          if (ox !== oy) {
            changed.push({ opp: opp.name, seed: seed, playing: p + 1, order: rx.order,
              size: rx.size, ceiling: rx.ceiling, x: ox, y: oy,
              xBid: p === 0 ? rx.bids.seat1 : rx.bids.seat2,
              yBid: p === 0 ? ry.bids.seat1 : ry.bids.seat2 });
          }
        }
      }
    });
    return agg;
  });

  var sum = function (key) {
    return perOpponent.reduce(function (s, a) { return s + a[key]; }, 0);
  };
  var games = sum('games');
  var card = function (bot, cls, score, w, d, l) {
    return '<div class="card version-card ' + cls + '"><h2>' + esc(bot.name) + '</h2>' +
      '<div class="big">' + (score / games).toFixed(1) + ' <span class="muted" style="font-size:15px">avg score / duel</span></div>' +
      '<div>' + w + ' wins · ' + d + ' draws · ' + l + ' losses over ' + games +
      ' duels · total ' + score + ' points</div>' +
      '<p class="muted small">' + esc(bot.blurb) + '</p></div>';
  };
  var delta = sum('yScore') - sum('xScore');
  $('version-summary').innerHTML = '<div class="version-cards">' +
    card(x, '', sum('xScore'), sum('xW'), sum('xD'), sum('xL')) +
    card(y, 'y', sum('yScore'), sum('yW'), sum('yD'), sum('yL')) +
    '</div><p class="card" style="margin-bottom:12px"><strong>Difference:</strong> ' +
    esc(y.name) + ' scores <span class="' + (delta >= 0 ? 'delta-good' : 'delta-bad') + '">' +
    (delta >= 0 ? '+' : '') + delta + ' points</span> ' +
    (delta >= 0 ? 'more' : 'fewer') + ' than ' + esc(x.name) + ' over the same ' + games +
    ' duels (' + (delta / games >= 0 ? '+' : '') + (delta / games).toFixed(1) +
    ' per duel) against Sprint, Marge and Zufall-fix on seeds ' + esc(seeds.join(', ')) + '.</p>';

  $('version-table').innerHTML =
    '<table><thead><tr><th>Opponent</th><th>' + esc(x.name) + '</th><th>' + esc(y.name) +
    '</th><th>Δ (Y − X)</th></tr></thead><tbody>' +
    perOpponent.map(function (a) {
      var d = a.yScore - a.xScore;
      return '<tr><td><strong>' + esc(a.opp.name) + '</strong><br><span class="muted small">' +
        a.games + ' seeds each</span></td>' +
        '<td>' + a.xScore + ' pts<br><span class="muted small">' + a.xW + 'W ' + a.xD + 'D ' + a.xL +
        'L · opp ' + a.oppVsX + '</span></td>' +
        '<td>' + a.yScore + ' pts<br><span class="muted small">' + a.yW + 'W ' + a.yD + 'D ' + a.yL +
        'L · opp ' + a.oppVsY + '</span></td>' +
        '<td class="' + (d >= 0 ? 'delta-good' : 'delta-bad') + '">' + (d >= 0 ? '+' : '') + d + '</td></tr>';
    }).join('') + '</tbody></table>';

  $('version-changed-count').textContent = '(' + changed.length + ' of ' +
    (games * 60) + ' orders)';
  $('version-changed').innerHTML = changed.length === 0
    ? '<p class="muted">No order changed outcome — the two versions play identically on these seeds.</p>'
    : '<table><thead><tr><th>Match</th><th>Order</th><th>' + esc(x.name) + '</th><th>' +
      esc(y.name) + '</th></tr></thead><tbody>' +
      changed.map(function (c) {
        var fmt = function (outcome, bid) {
          return outcome.replace('self', 'took it').replace('opponent', 'lost it') +
            ' <span class="muted small">(bid ' + (bid === null ? 'pass' : bid) + ')</span>';
        };
        return '<tr><td>vs ' + esc(c.opp) + '<br><span class="muted small">seed ' + esc(c.seed) +
          ' · playing ' + c.playing + '</span></td>' +
          '<td>#' + c.order + '<br><span class="muted small">size ' + c.size +
          ' · ceiling ' + c.ceiling + '</span></td>' +
          '<td>' + fmt(c.x, c.xBid) + '</td><td>' + fmt(c.y, c.yBid) + '</td></tr>';
      }).join('') + '</tbody></table>';
}
$('version-run').addEventListener('click', compareBotVersions);

// --------------------------------------------------------------- Developer
function renderRoster() {
  $('dev-roster').innerHTML = BA.BUILT_IN_BOTS.concat(BA.BOT_VERSIONS).map(function (b) {
    return '<div class="roster-item"><b>' + esc(b.name) + '</b> <code>' + b.id + '</code>' +
      '<p>' + esc(b.blurb) + '</p></div>';
  }).join('');
}

function devStatus(text, ok) {
  var el = $('dev-status');
  el.textContent = text;
  el.className = 'status-line ' + (ok ? 'ok' : 'err');
}

function exportCurrentDuelLog() {
  var log = replay.log || arena.log;
  $('dev-json').value = BA.exportDuelLogJson(log);
  devStatus('Exported ' + log.bots[0].name + ' vs ' + log.bots[1].name +
    ' · seed ' + log.seed + ' · hash ' + log.hash + ' (' +
    $('dev-json').value.length + ' characters).', true);
}
$('dev-export').addEventListener('click', exportCurrentDuelLog);
$('dev-download').addEventListener('click', function () {
  BA.downloadDuelLog(replay.log || arena.log);
  devStatus('Downloaded the duel log JSON.', true);
});
$('dev-copy').addEventListener('click', function () {
  if (!$('dev-json').value) exportCurrentDuelLog();
  $('dev-json').select();
  var done = function () { devStatus('Copied the duel log JSON to the clipboard.', true); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText($('dev-json').value).then(done, function () {
      document.execCommand('copy'); done();
    });
  } else { document.execCommand('copy'); done(); }
});

function importDuelLogFromText(text) {
  try {
    var log = BA.importDuelLogJson(text);
    openReplay(log, 60);
    devStatus('Imported and hash-verified: ' + log.result + ' · seed ' + log.seed +
      ' · hash ' + log.hash + '. Opened in Replay.', true);
    showScreen('replay');
  } catch (e) {
    devStatus('Import refused: ' + e.message, false);
  }
}
$('dev-import').addEventListener('click', function () {
  importDuelLogFromText($('dev-json').value);
});
$('dev-file').addEventListener('change', function () {
  var file = $('dev-file').files[0];
  if (!file) return;
  file.text().then(function (text) {
    $('dev-json').value = text;
    importDuelLogFromText(text);
  });
});

// -------------------------------------------------------------------- init
fillBotSelect($('arena-bot-a'), BA.BUILT_IN_BOTS, 'taktik');
fillBotSelect($('arena-bot-b'), BA.BUILT_IN_BOTS, 'marge');
fillBotSelect($('replay-bot-a'), BA.BUILT_IN_BOTS, 'taktik');
fillBotSelect($('replay-bot-b'), BA.BUILT_IN_BOTS, 'marge');
fillBotSelect($('version-x'), BA.BOT_VERSIONS, 'taktik-v1');
fillBotSelect($('version-y'), BA.BOT_VERSIONS, 'taktik-v2');
renderRoster();
startArenaDuel();
openReplay(arena.log, 0);
runLeaderboardRoundRobin();
compareBotVersions();

// Screenshot / deep-link presets: ?shot=arena|replay|leaderboard|versions
// (and &seed=…) puts the app in the exact state each screenshot shows.
(function applyShotPreset() {
  var q = new URLSearchParams(location.search);
  var shot = q.get('shot');
  if (!shot) return;
  var seed = q.get('seed') || 'arena-7';
  $('arena-seed').value = seed;
  $('replay-seed').value = seed;
  startArenaDuel();
  if (shot === 'arena') {
    arena.pos = 47; // playing 2, order 17: seats swapped, equal bids, seat 1 takes it
    renderArena();
    showScreen('arena');
  } else if (shot === 'replay') {
    openReplay(arena.log, 18); // stepped to order 18: a 13:13 tie decided by seat priority
    showScreen('replay');
  } else if (shot === 'leaderboard') {
    showScreen('leaderboard');
  } else if (shot === 'versions') {
    showScreen('versions');
  }
})();
