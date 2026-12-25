// Duel-log hashing, JSON export/import, and the league / version-comparison
// maths built on top of duel logs.
//
// Determinism contract: the same seed and the same two bots always produce
// the identical log, so the short hash below is a fingerprint of the whole
// duel. The arena and replay screens show seed + hash in large type; if two
// runs show the same hash, every order, bid and point matched.

import { playFullDuel, flattenDuelSteps } from './sealed-bid-duel-engine.js';

/** Canonical JSON: object keys sorted, so hashing ignores key order. */
export function canonicalJsonStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJsonStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJsonStringify(value[key])}`).join(',')}}`;
}

/** Short 8-hex-digit fingerprint of a duel log (cyrb53, folded to 32 bits). */
export function computeShortDuelLogHash(duelLog) {
  const { hash, ...logWithoutHash } = duelLog;
  const text = canonicalJsonStringify(logWithoutHash);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (((h2 >>> 0) ^ (h1 >>> 0)) >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

/** Play a duel and stamp it with its short log hash. */
export function playDuelWithHash({ botA, botB, seed }) {
  const duelLog = playFullDuel({ botA, botB, seed });
  duelLog.hash = computeShortDuelLogHash(duelLog);
  return duelLog;
}

/**
 * Import a duel log from JSON text (paste or file). Validates the shape and
 * re-computes the hash, so a tampered or truncated log is reported instead
 * of silently replayed. Returns { duelLog, hashMatches } or throws.
 */
export function importDuelLogFromJson(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('That is not valid JSON.');
  }
  if (!parsed || parsed.format !== 'botarena-duel-log/v1') {
    throw new Error('Not a BotArena duel log (missing format "botarena-duel-log/v1").');
  }
  if (!Array.isArray(parsed.playings) || parsed.playings.length !== 2
    || parsed.playings.some((playing) => !Array.isArray(playing.steps) || playing.steps.length !== 30)) {
    throw new Error('Duel log must contain 2 playings of 30 orders each.');
  }
  if (typeof parsed.seed !== 'string' || !parsed.botA || !parsed.botB || !parsed.totals) {
    throw new Error('Duel log is missing seed, bots or totals.');
  }
  const recomputedHash = computeShortDuelLogHash(parsed);
  return { duelLog: parsed, hashMatches: parsed.hash === recomputedHash, recomputedHash };
}

/** Full duel log as pretty JSON text, ready to download or copy. */
export function exportDuelLogAsJson(duelLog) {
  return JSON.stringify(duelLog, null, 2);
}

/**
 * Round-robin leaderboard: every pair duels once (a duel already plays both
 * seat assignments), league points 3 for a win and 1 for a draw.
 * Pair seeds derive from the league seed, so the table is reproducible.
 */
export function runRoundRobinLeaderboard(bots, leagueSeed) {
  const rows = new Map(bots.map((bot) => [bot.id, {
    botId: bot.id, name: bot.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, totalScorePoints: 0, totalMarginPoints: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i += 1) {
    for (let j = i + 1; j < bots.length; j += 1) {
      const seed = `${leagueSeed}:${bots[i].id}-vs-${bots[j].id}`;
      const duelLog = playDuelWithHash({ botA: bots[i], botB: bots[j], seed });
      duels.push(duelLog);
      const rowA = rows.get(bots[i].id);
      const rowB = rows.get(bots[j].id);
      rowA.played += 1; rowB.played += 1;
      rowA.totalScorePoints += duelLog.totals.botAPoints;
      rowB.totalScorePoints += duelLog.totals.botBPoints;
      rowA.totalMarginPoints += duelLog.totals.botAPoints - duelLog.totals.botBPoints;
      rowB.totalMarginPoints += duelLog.totals.botBPoints - duelLog.totals.botAPoints;
      if (duelLog.winnerBotId === null) {
        rowA.draws += 1; rowB.draws += 1;
        rowA.leaguePoints += 1; rowB.leaguePoints += 1;
      } else if (duelLog.winnerBotId === bots[i].id) {
        rowA.wins += 1; rowB.losses += 1; rowA.leaguePoints += 3;
      } else {
        rowB.wins += 1; rowA.losses += 1; rowB.leaguePoints += 3;
      }
    }
  }
  const table = [...rows.values()].map((row) => ({
    ...row,
    averageScorePoints: row.played ? row.totalScorePoints / row.played : 0,
  })).sort((a, b) => b.leaguePoints - a.leaguePoints
    || b.totalMarginPoints - a.totalMarginPoints
    || b.averageScorePoints - a.averageScorePoints
    || a.name.localeCompare(b.name));
  return { leagueSeed: String(leagueSeed), table, duels };
}

/**
 * Version comparison: version X and version Y each duel the same three
 * opponents on the same seed. Reports per-opponent totals, the overall
 * delta, and every individual order whose outcome changed between versions.
 */
export function compareBotVersions({ versionX, versionY, opponents, seed }) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    const duelX = playDuelWithHash({ botA: versionX, botB: opponent, seed });
    const duelY = playDuelWithHash({ botA: versionY, botB: opponent, seed });
    totalX += duelX.totals.botAPoints;
    totalY += duelY.totals.botAPoints;
    perOpponent.push({
      opponentId: opponent.id,
      opponentName: opponent.name,
      versionXPoints: duelX.totals.botAPoints,
      opponentPointsVsX: duelX.totals.botBPoints,
      versionYPoints: duelY.totals.botAPoints,
      opponentPointsVsY: duelY.totals.botBPoints,
      deltaPoints: duelY.totals.botAPoints - duelX.totals.botAPoints,
      hashX: duelX.hash,
      hashY: duelY.hash,
    });
    const stepsX = flattenDuelSteps(duelX);
    const stepsY = flattenDuelSteps(duelY);
    stepsX.forEach((stepX, index) => {
      const stepY = stepsY[index];
      const outcomeOf = (step, versionId) => (step.winnerBotId === versionId
        ? `won +${step.profitPoints}`
        : step.winnerBotId === null ? 'unclaimed' : 'lost to opponent');
      const outcomeX = outcomeOf(stepX, versionX.id);
      const outcomeY = outcomeOf(stepY, versionY.id);
      if (outcomeX !== outcomeY) {
        changedOrders.push({
          opponentName: opponent.name,
          playingNumber: stepX.playingNumber,
          orderNumber: stepX.orderNumber,
          sizeUnits: stepX.sizeUnits,
          ceilingPoints: stepX.ceilingPoints,
          outcomeX,
          outcomeY,
        });
      }
    });
  }
  return {
    seed: String(seed),
    versionX: { id: versionX.id, name: versionX.name },
    versionY: { id: versionY.id, name: versionY.name },
    perOpponent,
    totalXPoints: totalX,
    totalYPoints: totalY,
    totalDeltaPoints: totalY - totalX,
    changedOrders,
  };
}
