// BotArena screens and controls: Arena (live duel), Replay (from seed),
// Leaderboard (round-robin), Compare versions (X vs Y, same opponents and
// seed) and Developer (bot interface, custom bot, JSON export/import).
//
// Screenshot scenes: ?shot=arena|replay|leaderboard|compare&seed=<seed>
// stages the real app at a fixed, deterministic moment (no mockups).

import {
  flattenDuelSteps, explainStepOutcome, STARTING_CAPACITY_UNITS,
} from './sealed-bid-duel-engine.js';
import {
  BUILT_IN_BOTS, BOT_VERSIONS, COMPARISON_OPPONENTS, findBotById,
} from './built-in-bot-strategies.js';
import {
  playDuelWithHash, runRoundRobinLeaderboard, compareBotVersions,
  exportDuelLogAsJson, importDuelLogFromJson,
} from './duel-log-hash-export-import.js';

const $ = (id) => document.getElementById(id);
const customBots = [];
const allSelectableBots = () => [...BUILT_IN_BOTS, ...customBots];

function fillBotSelect(select, bots, selectedId) {
  select.innerHTML = bots.map((bot) =>
    `<option value="${bot.id}"${bot.id === selectedId ? ' selected' : ''}>${bot.name}</option>`).join('');
}

function botName(duelLog, botId) {
  if (duelLog.botA.id === botId) return duelLog.botA.name;
  if (duelLog.botB.id === botId) return duelLog.botB.name;
  return findBotById(botId, customBots)?.name ?? botId;
}

/**
 * Render the two seat cards + centre order card for a duel at a given step
 * count (0 = before order 1, 60 = finished). Scores/capacities shown are the
 * state after that many steps, within the current playing.
 */
function renderDuelAtStep(gridElement, duelLog, stepsShown) {
  const steps = flattenDuelSteps(duelLog);
  const step = stepsShown > 0 ? steps[stepsShown - 1] : null;
  const playingNumber = step ? step.playingNumber : 1;
  const playing = duelLog.playings[playingNumber - 1];
  const nameInSeat = (seat) => botName(duelLog, seat === 1 ? playing.seat1BotId : playing.seat2BotId);
  const taglineInSeat = (seat) => findBotById(seat === 1 ? playing.seat1BotId : playing.seat2BotId, customBots)?.tagline ?? '';

  // Combined totals up to the shown step (both playings so far).
  const combined = { [duelLog.botA.id]: 0, [duelLog.botB.id]: 0 };
  steps.slice(0, stepsShown).forEach((s) => {
    if (s.winnerBotId) combined[s.winnerBotId] += s.profitPoints;
  });

  const seatCard = (seat) => {
    const capacity = step ? step.capacityLeftAfter[`seat${seat}`] : STARTING_CAPACITY_UNITS;
    const playingScore = step ? step.scoreAfter[`seat${seat}`] : 0;
    const bid = step ? step.bids[`seat${seat}`] : null;
    const judgement = step ? step.bidValidity[`seat${seat}`] : null;
    const won = step && step.winnerSeat === seat;
    const bidClass = !step ? '' : won ? 'won' : judgement && !judgement.valid && bid !== null ? 'invalid' : '';
    const bidText = !step ? 'sealed bid ready'
      : bid === null ? 'PASS'
      : `BID ${bid}${judgement.valid ? '' : ' ✗ invalid'}${won ? ` · WON +${step.profitPoints}` : ''}`;
    const botId = seat === 1 ? playing.seat1BotId : playing.seat2BotId;
    return `<div class="bot-card seat${seat}${won ? ' winner' : ''}">
      <div class="seat-label">SEAT ${seat}${seat === 1 ? ' · WINS TIES' : ''}</div>
      <div class="bot-name">${nameInSeat(seat)}</div>
      <div class="bot-tagline">${taglineInSeat(seat)}</div>
      <div class="big-score">${combined[botId]}</div>
      <div class="score-caption">total points (this playing: ${playingScore})</div>
      <div class="capacity-bar"><div class="capacity-fill" style="width:${(capacity / STARTING_CAPACITY_UNITS) * 100}%"></div></div>
      <div class="score-caption">capacity left: <b>${capacity}</b> / ${STARTING_CAPACITY_UNITS} units</div>
      <div class="bid-chip ${bidClass}">${bidText}</div>
    </div>`;
  };

  const orderCard = step
    ? `<div class="bot-card order-card">
        <div class="order-title">PLAYING ${playingNumber} OF 2 · ORDER ${step.orderNumber} / 30</div>
        <div class="order-main">${step.sizeUnits} unit${step.sizeUnits > 1 ? 's' : ''}</div>
        <div class="order-facts">ceiling <b>${step.ceilingPoints}</b> pts<br>
        delivery cost <b>${step.costPoints}</b> pts (3/unit)<br>
        ${step.winnerSeat === null ? 'result: <b>unclaimed</b>' : `winner: <b>${nameInSeat(step.winnerSeat)}</b>`}</div>
        <div class="tie-note">Lowest valid bid wins · Seat 1 wins ties</div>
      </div>`
    : `<div class="bot-card order-card">
        <div class="order-title">PLAYING 1 OF 2 · READY</div>
        <div class="order-main">30 orders</div>
        <div class="order-facts">Press play or step forward.<br>Seats swap for playing 2.</div>
        <div class="tie-note">Lowest valid bid wins · Seat 1 wins ties</div>
      </div>`;

  gridElement.innerHTML = seatCard(1) + orderCard + seatCard(2);
  return { step, playingNumber, nameInSeat };
}

function resultSummaryText(duelLog) {
  const { botAPoints, botBPoints } = duelLog.totals;
  if (duelLog.winnerBotId === null) return `Final: draw ${botAPoints}–${botBPoints}.`;
  return `Final: ${botName(duelLog, duelLog.winnerBotId)} wins ${Math.max(botAPoints, botBPoints)}–${Math.min(botAPoints, botBPoints)} (${duelLog.botA.name} ${botAPoints}, ${duelLog.botB.name} ${botBPoints}).`;
}

/** A playable duel viewer (used by both Arena and Replay). */
function createDuelViewer(prefix) {
  const viewer = {
    duelLog: null, stepsShown: 0, timer: null,
    setDuel(duelLog, stepsShown = 0) {
      this.duelLog = duelLog;
      this.stepsShown = stepsShown;
      this.stop();
      $(`${prefix}-seed-big`).textContent = duelLog.seed;
      $(`${prefix}-hash-big`).textContent = `#${duelLog.hash}`;
      $(`${prefix}-result-summary`).textContent = resultSummaryText(duelLog);
      this.render();
    },
    render() {
      if (!this.duelLog) return;
      const { step, nameInSeat } = renderDuelAtStep($(`${prefix}-duel-grid`), this.duelLog, this.stepsShown);
      $(`${prefix}-progress-slider`).value = this.stepsShown;
      $(`${prefix}-progress-label`).textContent = step
        ? `Playing ${step.playingNumber}/2 · order ${step.orderNumber}/30 · step ${this.stepsShown}/60`
        : 'Step 0/60 — before order 1';
      $(`${prefix}-explanation`).innerHTML = step
        ? `<b>Why:</b> ${explainStepOutcome(step, nameInSeat)}`
        : 'Both bots submit hidden bids per order. Step forward to reveal them.';
      $(`${prefix}-step-back`).disabled = this.stepsShown <= 0;
      $(`${prefix}-step-forward`).disabled = this.stepsShown >= 60;
      if (prefix === 'arena') renderArenaLogTable(this.duelLog, this.stepsShown);
    },
    stepBy(delta) {
      this.stepsShown = Math.min(60, Math.max(0, this.stepsShown + delta));
      this.render();
    },
    stop() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      $(`${prefix}-play-pause`).textContent = '▶ Play';
    },
    togglePlay() {
      if (this.timer) { this.stop(); return; }
      if (this.stepsShown >= 60) this.stepsShown = 0;
      $(`${prefix}-play-pause`).textContent = '⏸ Pause';
      this.timer = setInterval(() => {
        this.stepBy(1);
        if (this.stepsShown >= 60) this.stop();
      }, 650);
    },
  };
  $(`${prefix}-step-back`).addEventListener('click', () => { viewer.stop(); viewer.stepBy(-1); });
  $(`${prefix}-step-forward`).addEventListener('click', () => { viewer.stop(); viewer.stepBy(1); });
  $(`${prefix}-play-pause`).addEventListener('click', () => viewer.togglePlay());
  $(`${prefix}-progress-slider`).addEventListener('input', (event) => {
    viewer.stop();
    viewer.stepsShown = Number(event.target.value);
    viewer.render();
  });
  return viewer;
}

function renderArenaLogTable(duelLog, stepsShown) {
  const steps = flattenDuelSteps(duelLog).slice(0, stepsShown);
  const rows = steps.map((step) => {
    const playing = duelLog.playings[step.playingNumber - 1];
    const name1 = botName(duelLog, playing.seat1BotId);
    const name2 = botName(duelLog, playing.seat2BotId);
    const bid = (value) => (value === null ? 'pass' : value);
    const winner = step.winnerSeat === null ? 'unclaimed'
      : `${step.winnerSeat === 1 ? name1 : name2} +${step.profitPoints}`;
    return `<tr><td>P${step.playingNumber} #${step.orderNumber}</td>
      <td>${step.sizeUnits}u · ceil ${step.ceilingPoints} · cost ${step.costPoints}</td>
      <td>${name1}: ${bid(step.bids.seat1)}</td><td>${name2}: ${bid(step.bids.seat2)}</td>
      <td class="winner-cell">${winner}</td>
      <td class="num">${step.scoreAfter.seat1}–${step.scoreAfter.seat2}</td></tr>`;
  }).join('');
  $('arena-log-table').innerHTML = `<tr><th>Order</th><th>Size / ceiling / cost</th>
    <th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th><th class="num">Playing score</th></tr>${rows}`;
}

const arenaViewer = createDuelViewer('arena');
const replayViewer = createDuelViewer('replay');

function startArenaDuel(stepsShown = 0) {
  const botA = findBotById($('arena-bot-a').value, customBots);
  const botB = findBotById($('arena-bot-b').value, customBots);
  const seed = $('arena-seed').value.trim() || 'arena-2026';
  arenaViewer.setDuel(playDuelWithHash({ botA, botB, seed }), stepsShown);
}
function loadReplayDuel(stepsShown = 0) {
  const botA = findBotById($('replay-bot-a').value, customBots);
  const botB = findBotById($('replay-bot-b').value, customBots);
  const seed = $('replay-seed').value.trim() || 'arena-2026';
  replayViewer.setDuel(playDuelWithHash({ botA, botB, seed }), stepsShown);
}

function runLeaderboard() {
  const seed = $('leaderboard-seed').value.trim() || 'league-2026';
  const { table, duels } = runRoundRobinLeaderboard(BUILT_IN_BOTS, seed);
  $('leaderboard-table').innerHTML = `<tr><th>#</th><th>Bot</th><th class="num">Played</th>
    <th class="num">W</th><th class="num">D</th><th class="num">L</th>
    <th class="num">League pts (3/1)</th><th class="num">Avg score</th><th class="num">Total margin</th></tr>`
    + table.map((row, index) => `<tr class="${index === 0 ? 'champion' : ''}">
      <td>${index + 1}</td><td><b>${row.name}</b></td><td class="num">${row.played}</td>
      <td class="num">${row.wins}</td><td class="num">${row.draws}</td><td class="num">${row.losses}</td>
      <td class="num"><b>${row.leaguePoints}</b></td><td class="num">${row.averageScorePoints.toFixed(1)}</td>
      <td class="num">${row.totalMarginPoints >= 0 ? '+' : ''}${row.totalMarginPoints}</td></tr>`).join('');
  $('leaderboard-pairs').innerHTML = `<tr><th>Duel</th><th class="num">Score</th><th>Winner</th><th>Seed</th><th>Log hash</th></tr>`
    + duels.map((duel) => `<tr><td>${duel.botA.name} vs ${duel.botB.name}</td>
      <td class="num">${duel.totals.botAPoints}–${duel.totals.botBPoints}</td>
      <td>${duel.winnerBotId === null ? 'draw' : botName(duel, duel.winnerBotId)}</td>
      <td><code>${duel.seed}</code></td><td><code>#${duel.hash}</code></td></tr>`).join('');
}

function runComparison() {
  const versionX = BOT_VERSIONS.find((bot) => bot.id === $('compare-version-x').value);
  const versionY = BOT_VERSIONS.find((bot) => bot.id === $('compare-version-y').value);
  const seed = $('compare-seed').value.trim() || 'compare-2026';
  const report = compareBotVersions({ versionX, versionY, opponents: COMPARISON_OPPONENTS, seed });
  const deltaText = (delta) => `<span class="${delta > 0 ? 'delta-positive' : delta < 0 ? 'delta-negative' : ''}">${delta > 0 ? '+' : ''}${delta}</span>`;
  $('compare-headline').innerHTML =
    `${report.versionY.name} vs ${report.versionX.name} on seed “${report.seed}”: `
    + `${report.totalYPoints} vs ${report.totalXPoints} points (Δ ${deltaText(report.totalDeltaPoints)})`;
  $('compare-table').innerHTML = `<tr><th>Opponent (same seed)</th>
    <th class="num">${report.versionX.name}</th><th class="num">Opp.</th>
    <th class="num">${report.versionY.name}</th><th class="num">Opp.</th>
    <th class="num">Δ Y − X</th><th>Log hashes X / Y</th></tr>`
    + report.perOpponent.map((row) => `<tr><td><b>${row.opponentName}</b></td>
      <td class="num">${row.versionXPoints}</td><td class="num">${row.opponentPointsVsX}</td>
      <td class="num">${row.versionYPoints}</td><td class="num">${row.opponentPointsVsY}</td>
      <td class="num">${deltaText(row.deltaPoints)}</td>
      <td><code>#${row.hashX}</code> / <code>#${row.hashY}</code></td></tr>`).join('');
  $('compare-changed-title').textContent =
    `Orders whose outcome changed (${report.changedOrders.length} of ${report.perOpponent.length * 60})`;
  $('compare-changed-table').innerHTML = `<tr><th>Opponent</th><th>Order</th><th>Size / ceiling</th>
    <th>${report.versionX.name}</th><th>${report.versionY.name}</th></tr>`
    + (report.changedOrders.length
      ? report.changedOrders.map((row) => `<tr><td>${row.opponentName}</td>
          <td>P${row.playingNumber} #${row.orderNumber}</td>
          <td>${row.sizeUnits}u · ceil ${row.ceilingPoints}</td>
          <td>${row.outcomeX}</td><td>${row.outcomeY}</td></tr>`).join('')
      : '<tr><td colspan="5">No order changed outcome — the versions played identically on this seed.</td></tr>');
}

// ---- Developer screen ----
const INTERFACE_EXAMPLE = `// Bot interface: return an integer bid, or null to pass.
// visible = {
//   orderNumber, ordersRemainingAfterThis,
//   orderSizeUnits (1-5), ceilingPoints (8-28),
//   costPointsPerUnit (3), deliveryCostPoints,
//   ownCapacityLeftUnits (starts 24), ownScorePoints,
//   seat (1 or 2), tiePrioritySeat (1)
// }
// Valid bid: deliveryCostPoints < bid <= ceilingPoints,
// and ownCapacityLeftUnits >= orderSizeUnits.
// Lowest valid bid wins; Seat 1 wins ties.
function decideBid(visible) {
  if (visible.ownCapacityLeftUnits < visible.orderSizeUnits) return null;
  return visible.deliveryCostPoints + 1; // minimum profitable bid
}`;

function initDeveloperScreen() {
  $('developer-interface-code').textContent = INTERFACE_EXAMPLE;
  $('developer-custom-bot-code').value = `function decideBid(visible) {
  // MyBot: bid low on small orders, demand margin on big ones.
  if (visible.ownCapacityLeftUnits < visible.orderSizeUnits) return null;
  const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
  if (headroom < 2) return null;
  const share = visible.orderSizeUnits >= 4 ? 0.4 : 0.1;
  return visible.deliveryCostPoints + 1 + Math.floor(headroom * share);
}`;
  $('developer-register-bot').addEventListener('click', () => {
    const status = $('developer-bot-status');
    try {
      const factory = new Function(`${$('developer-custom-bot-code').value}\nreturn decideBid;`);
      const decideBid = factory();
      if (typeof decideBid !== 'function') throw new Error('decideBid is not a function');
      const probe = decideBid({
        orderNumber: 1, ordersRemainingAfterThis: 29, orderSizeUnits: 2, ceilingPoints: 20,
        costPointsPerUnit: 3, deliveryCostPoints: 6, ownCapacityLeftUnits: 24,
        ownScorePoints: 0, seat: 1, tiePrioritySeat: 1,
      });
      if (probe !== null && !Number.isInteger(probe)) throw new Error(`probe bid must be an integer or null, got ${probe}`);
      const existing = customBots.findIndex((bot) => bot.id === 'mybot');
      const myBot = {
        id: 'mybot', name: 'MyBot', family: 'Custom', version: 'custom',
        tagline: 'Your custom bot from the Developer screen.',
        createDecideBid: () => decideBid,
      };
      if (existing >= 0) customBots[existing] = myBot; else customBots.push(myBot);
      fillBotSelect($('arena-bot-a'), allSelectableBots(), $('arena-bot-a').value);
      fillBotSelect($('arena-bot-b'), allSelectableBots(), 'mybot');
      fillBotSelect($('replay-bot-a'), allSelectableBots(), $('replay-bot-a').value);
      fillBotSelect($('replay-bot-b'), allSelectableBots(), $('replay-bot-b').value);
      status.className = 'status-line ok';
      status.textContent = `MyBot registered (probe bid ${probe}) — selected as Bot B in the Arena.`;
      startArenaDuel(0);
    } catch (error) {
      status.className = 'status-line err';
      status.textContent = `Could not register bot: ${error.message}`;
    }
  });

  $('developer-export').addEventListener('click', () => {
    $('developer-json-text').value = exportDuelLogAsJson(arenaViewer.duelLog);
    const status = $('developer-json-status');
    status.className = 'status-line ok';
    status.textContent = `Exported ${arenaViewer.duelLog.botA.name} vs ${arenaViewer.duelLog.botB.name}, seed “${arenaViewer.duelLog.seed}”, hash #${arenaViewer.duelLog.hash}.`;
  });
  $('developer-download').addEventListener('click', () => {
    if (!$('developer-json-text').value) $('developer-export').click();
    const blob = new Blob([$('developer-json-text').value], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `botarena-duel-${arenaViewer.duelLog.seed}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  });
  $('developer-import').addEventListener('click', () => {
    const status = $('developer-json-status');
    try {
      const { duelLog, hashMatches, recomputedHash } = importDuelLogFromJson($('developer-json-text').value);
      replayViewer.setDuel({ ...duelLog, hash: recomputedHash }, 0);
      showScreen('replay');
      status.className = `status-line ${hashMatches ? 'ok' : 'err'}`;
      status.textContent = hashMatches
        ? `Imported and hash verified (#${recomputedHash}).`
        : `Imported, but stored hash did not match recomputed #${recomputedHash} — log was edited.`;
    } catch (error) {
      status.className = 'status-line err';
      status.textContent = `Import failed: ${error.message}`;
    }
  });
}

// ---- Screen switching + boot (including deterministic screenshot scenes) ----
function showScreen(name) {
  document.querySelectorAll('nav.screens button').forEach((button) =>
    button.classList.toggle('active', button.dataset.screen === name));
  document.querySelectorAll('section.screen').forEach((section) =>
    section.classList.toggle('active', section.id === `screen-${name}`));
}

function init() {
  fillBotSelect($('arena-bot-a'), allSelectableBots(), 'taktik');
  fillBotSelect($('arena-bot-b'), allSelectableBots(), 'sprint');
  fillBotSelect($('replay-bot-a'), allSelectableBots(), 'taktik');
  fillBotSelect($('replay-bot-b'), allSelectableBots(), 'sprint');
  fillBotSelect($('compare-version-x'), BOT_VERSIONS, 'taktik');
  fillBotSelect($('compare-version-y'), BOT_VERSIONS, 'taktik-v2');
  document.querySelectorAll('nav.screens button').forEach((button) =>
    button.addEventListener('click', () => showScreen(button.dataset.screen)));
  // Keyboard transport for whichever duel viewer is on screen:
  // Space = play/pause, ArrowRight/ArrowLeft = step forward/back.
  document.addEventListener('keydown', (event) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
    const activeScreen = document.querySelector('section.screen.active')?.id;
    const viewer = activeScreen === 'screen-arena' ? arenaViewer
      : activeScreen === 'screen-replay' ? replayViewer : null;
    if (!viewer) return;
    if (event.code === 'Space') { event.preventDefault(); viewer.togglePlay(); }
    else if (event.key === 'ArrowRight') { viewer.stop(); viewer.stepBy(1); }
    else if (event.key === 'ArrowLeft') { viewer.stop(); viewer.stepBy(-1); }
  });
  $('arena-new-duel').addEventListener('click', () => startArenaDuel(0));
  $('replay-load').addEventListener('click', () => loadReplayDuel(0));
  $('leaderboard-run').addEventListener('click', runLeaderboard);
  $('compare-run').addEventListener('click', runComparison);
  initDeveloperScreen();

  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  const seed = params.get('seed');
  if (seed) {
    $('arena-seed').value = seed;
    $('replay-seed').value = seed;
    $('leaderboard-seed').value = seed;
    $('compare-seed').value = seed;
  }
  // Deterministic screenshot scenes stage the real app mid-duel.
  if (shot === 'arena') { showScreen('arena'); startArenaDuel(14); loadReplayDuel(0); }
  else if (shot === 'replay') { showScreen('replay'); startArenaDuel(0); loadReplayDuel(41); }
  else if (shot === 'leaderboard') { showScreen('leaderboard'); startArenaDuel(0); loadReplayDuel(0); }
  else if (shot === 'compare') { showScreen('compare'); startArenaDuel(0); loadReplayDuel(0); }
  else { startArenaDuel(0); loadReplayDuel(0); }
  runLeaderboard();
  runComparison();
}

init();
