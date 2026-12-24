// Duel log export / import — move a full duel between machines as JSON.
//
// exportDuelLogJson(log)  -> the duel log as pretty JSON text (seed, both
//                            bots, all 30 orders, both playings round by
//                            round, totals and the log hash).
// importDuelLogJson(text) -> validates the text and returns the log, after
//                            recomputing the hash: a log whose hash does not
//                            match its contents is rejected, so an imported
//                            replay is provably the duel that was exported.
// downloadDuelLog(log)    -> saves the JSON as a file from the browser.

'use strict';

var BotArena = (typeof BotArena !== 'undefined' && BotArena) || {};

BotArena.exportDuelLogJson = function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
};

BotArena.importDuelLogJson = function importDuelLogJson(text) {
  var log;
  try {
    log = JSON.parse(text);
  } catch (e) {
    throw new Error('That is not valid JSON: ' + e.message);
  }
  if (!log || log.app !== 'BotArena' || !Array.isArray(log.playings) ||
      log.playings.length !== 2 || !Array.isArray(log.orders) ||
      log.orders.length !== 30 || !log.bots || log.bots.length !== 2) {
    throw new Error('That JSON is not a BotArena duel log (expected app "BotArena", 30 orders, 2 playings, 2 bots).');
  }
  for (var p = 0; p < 2; p++) {
    if (!Array.isArray(log.playings[p].rounds) || log.playings[p].rounds.length !== 30) {
      throw new Error('Playing ' + (p + 1) + ' does not hold 30 rounds — the log is incomplete.');
    }
  }
  var recomputed = BotArena.hashDuelLog(log);
  if (log.hash !== recomputed) {
    throw new Error('Hash mismatch: the log says ' + log.hash + ' but its contents hash to ' +
      recomputed + '. The log was edited or corrupted, so it is not imported.');
  }
  return log;
};

BotArena.downloadDuelLog = function downloadDuelLog(log) {
  var blob = new Blob([BotArena.exportDuelLogJson(log)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'botarena-duel-seed-' + log.seed + '-' + log.hash + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
};

if (typeof module !== 'undefined' && module.exports) module.exports = BotArena;
