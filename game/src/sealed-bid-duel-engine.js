// BotArena sealed-bid duel engine.
//
// Rules (exactly as briefed):
//   - A duel is a fixed sequence of 30 delivery orders, played twice.
//   - Every order needs 1-5 units of capacity and has a ceiling of 8-28 points.
//   - Each bot starts every playing with 24 units of capacity.
//   - For every order both bots see the order size, the ceiling and their own
//     remaining capacity, then submit a hidden integer bid or pass.
//   - A bid is valid only when it is above the delivery cost (3 points per
//     unit), at or below the ceiling, and the bot still has the capacity.
//   - The lowest valid bid wins the order (sealed-bid reverse auction).
//     Ties go to the fixed seat priority: Seat 1 wins every tie.
//   - The winner spends the capacity and earns profit = bid - cost.
//     With no valid bid the order stays unclaimed.
//   - The same 30 orders are then played again with the seats swapped.
//     The higher combined total wins the duel; equal totals are a draw.
//
// Everything is deterministic: the same seed and the same two bots always
// produce the identical duel log (and therefore the identical log hash).

export const ORDERS_PER_PLAYING = 30;
export const STARTING_CAPACITY_UNITS = 24;
export const COST_POINTS_PER_UNIT = 3;
export const MIN_ORDER_SIZE_UNITS = 1;
export const MAX_ORDER_SIZE_UNITS = 5;
export const MIN_CEILING_POINTS = 8;
export const MAX_CEILING_POINTS = 28;
export const TIE_PRIORITY_SEAT = 1; // Seat 1 wins every tied bid, in both playings.

/** Hash any seed text into a stable 32-bit unsigned integer. */
export function hashSeedTextToUint32(seedText) {
  let hash = 0x811c9dc5;
  const text = String(seedText);
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Small fast deterministic PRNG (mulberry32); same seed, same stream. */
export function createSeededRandom(seedText) {
  let state = hashSeedTextToUint32(seedText) || 1;
  return function nextRandomFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The 30 delivery orders of a duel, generated purely from the seed. */
export function generateOrderSequenceFromSeed(seed) {
  const random = createSeededRandom(`botarena-orders:${seed}`);
  const orders = [];
  for (let index = 0; index < ORDERS_PER_PLAYING; index += 1) {
    const sizeUnits = MIN_ORDER_SIZE_UNITS + Math.floor(random() * (MAX_ORDER_SIZE_UNITS - MIN_ORDER_SIZE_UNITS + 1));
    const ceilingPoints = MIN_CEILING_POINTS + Math.floor(random() * (MAX_CEILING_POINTS - MIN_CEILING_POINTS + 1));
    orders.push({ orderNumber: index + 1, sizeUnits, ceilingPoints, costPoints: sizeUnits * COST_POINTS_PER_UNIT });
  }
  return orders;
}

/**
 * Why a bid counts or not. Returns { valid, reason } with a plain-English
 * reason the replay screen shows verbatim.
 */
export function judgeBidValidity(bid, order, capacityLeftUnits) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not an integer` };
  if (capacityLeftUnits < order.sizeUnits) {
    return { valid: false, reason: `needs ${order.sizeUnits} capacity, only ${capacityLeftUnits} left` };
  }
  if (bid <= order.costPoints) {
    return { valid: false, reason: `bid ${bid} is not above the delivery cost ${order.costPoints}` };
  }
  if (bid > order.ceilingPoints) {
    return { valid: false, reason: `bid ${bid} is above the ceiling ${order.ceilingPoints}` };
  }
  return { valid: true, reason: 'valid bid' };
}

/**
 * The visible state handed to a bot's decideBid function. A bot sees the
 * order, the ceiling, its own remaining capacity and its own score — never
 * the opponent's bid, capacity or score (sealed bid).
 */
export function buildVisibleStateForBot({ order, orderIndex, capacityLeftUnits, ownScorePoints, seat }) {
  return Object.freeze({
    orderNumber: order.orderNumber,
    ordersRemainingAfterThis: ORDERS_PER_PLAYING - orderIndex - 1,
    orderSizeUnits: order.sizeUnits,
    ceilingPoints: order.ceilingPoints,
    costPointsPerUnit: COST_POINTS_PER_UNIT,
    deliveryCostPoints: order.costPoints,
    ownCapacityLeftUnits: capacityLeftUnits,
    ownScorePoints,
    seat,
    tiePrioritySeat: TIE_PRIORITY_SEAT,
  });
}

/**
 * Play one playing (30 orders) with botInSeat1 / botInSeat2.
 * A bot is { id, name, createDecideBid(duelSeed, seat, playingNumber) }
 * where createDecideBid returns decideBid(visibleState) -> integer | null.
 */
export function playOnePlaying({ orders, botInSeat1, botInSeat2, duelSeed, playingNumber }) {
  const seats = [
    { seat: 1, bot: botInSeat1, capacityLeftUnits: STARTING_CAPACITY_UNITS, scorePoints: 0, ordersWon: 0 },
    { seat: 2, bot: botInSeat2, capacityLeftUnits: STARTING_CAPACITY_UNITS, scorePoints: 0, ordersWon: 0 },
  ];
  for (const side of seats) {
    side.decideBid = side.bot.createDecideBid(duelSeed, side.seat, playingNumber);
  }

  const steps = [];
  orders.forEach((order, orderIndex) => {
    const bids = seats.map((side) => {
      const visible = buildVisibleStateForBot({
        order, orderIndex, capacityLeftUnits: side.capacityLeftUnits,
        ownScorePoints: side.scorePoints, seat: side.seat,
      });
      let bid = null;
      try { bid = side.decideBid(visible); } catch { bid = null; }
      return bid === undefined ? null : bid;
    });
    const judgements = seats.map((side, i) => judgeBidValidity(bids[i], order, side.capacityLeftUnits));

    let winnerSeat = null;
    const validSeats = seats.filter((side, i) => judgements[i].valid);
    if (validSeats.length === 1) {
      winnerSeat = validSeats[0].seat;
    } else if (validSeats.length === 2) {
      if (bids[0] < bids[1]) winnerSeat = 1;
      else if (bids[1] < bids[0]) winnerSeat = 2;
      else winnerSeat = TIE_PRIORITY_SEAT;
    }

    let profitPoints = 0;
    if (winnerSeat !== null) {
      const winner = seats[winnerSeat - 1];
      profitPoints = bids[winnerSeat - 1] - order.costPoints;
      winner.capacityLeftUnits -= order.sizeUnits;
      winner.scorePoints += profitPoints;
      winner.ordersWon += 1;
    }

    steps.push({
      playingNumber,
      orderNumber: order.orderNumber,
      sizeUnits: order.sizeUnits,
      ceilingPoints: order.ceilingPoints,
      costPoints: order.costPoints,
      bids: { seat1: bids[0], seat2: bids[1] },
      bidValidity: { seat1: judgements[0], seat2: judgements[1] },
      winnerSeat,
      winnerBotId: winnerSeat === null ? null : seats[winnerSeat - 1].bot.id,
      profitPoints,
      capacityLeftAfter: { seat1: seats[0].capacityLeftUnits, seat2: seats[1].capacityLeftUnits },
      scoreAfter: { seat1: seats[0].scorePoints, seat2: seats[1].scorePoints },
    });
  });

  return {
    playingNumber,
    seat1BotId: botInSeat1.id,
    seat2BotId: botInSeat2.id,
    steps,
    seatTotals: {
      seat1: { botId: botInSeat1.id, scorePoints: seats[0].scorePoints, ordersWon: seats[0].ordersWon, capacityLeftUnits: seats[0].capacityLeftUnits },
      seat2: { botId: botInSeat2.id, scorePoints: seats[1].scorePoints, ordersWon: seats[1].ordersWon, capacityLeftUnits: seats[1].capacityLeftUnits },
    },
  };
}

/**
 * Play a full duel: the same 30 orders twice, seats swapped for the second
 * playing, capacities reset to 24. Returns the complete duel log object
 * (hash is attached by duel-log-hash-export-import.js).
 */
export function playFullDuel({ botA, botB, seed }) {
  const orders = generateOrderSequenceFromSeed(seed);
  const playing1 = playOnePlaying({ orders, botInSeat1: botA, botInSeat2: botB, duelSeed: seed, playingNumber: 1 });
  const playing2 = playOnePlaying({ orders, botInSeat1: botB, botInSeat2: botA, duelSeed: seed, playingNumber: 2 });

  const totalA = playing1.seatTotals.seat1.scorePoints + playing2.seatTotals.seat2.scorePoints;
  const totalB = playing1.seatTotals.seat2.scorePoints + playing2.seatTotals.seat1.scorePoints;
  const winnerBotId = totalA > totalB ? botA.id : totalB > totalA ? botB.id : null;

  return {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    rules: {
      ordersPerPlaying: ORDERS_PER_PLAYING,
      startingCapacityUnits: STARTING_CAPACITY_UNITS,
      costPointsPerUnit: COST_POINTS_PER_UNIT,
      tiePrioritySeat: TIE_PRIORITY_SEAT,
    },
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    orders,
    playings: [playing1, playing2],
    totals: { botAPoints: totalA, botBPoints: totalB },
    winnerBotId,
    result: winnerBotId === null ? 'draw' : 'win',
  };
}

/** All 60 steps of a duel in play order (playing 1, then playing 2). */
export function flattenDuelSteps(duelLog) {
  return duelLog.playings.flatMap((playing) => playing.steps);
}

/**
 * Plain-English explanation of one step, used by the replay screen:
 * who bid what, why the winner won (lowest valid bid, tie priority,
 * the only valid bid) or why the order stayed unclaimed.
 */
export function explainStepOutcome(step, nameOfBotInSeat) {
  const name1 = nameOfBotInSeat(1);
  const name2 = nameOfBotInSeat(2);
  const bidText = (bid, judgement) => (bid === null ? 'passed' : `bid ${bid}${judgement.valid ? '' : ` (invalid: ${judgement.reason})`}`);
  const opening = `${name1} (Seat 1) ${bidText(step.bids.seat1, step.bidValidity.seat1)}; `
    + `${name2} (Seat 2) ${bidText(step.bids.seat2, step.bidValidity.seat2)}. `
    + `Order needs ${step.sizeUnits} capacity, cost ${step.costPoints}, ceiling ${step.ceilingPoints}.`;
  if (step.winnerSeat === null) {
    return `${opening} No valid bid, so the order stays unclaimed and nobody spends capacity.`;
  }
  const winnerName = nameOfBotInSeat(step.winnerSeat);
  const bothValid = step.bidValidity.seat1.valid && step.bidValidity.seat2.valid;
  let why;
  if (bothValid && step.bids.seat1 === step.bids.seat2) {
    why = `Both valid bids tie at ${step.bids.seat1}, and the fixed seat priority gives ties to Seat ${TIE_PRIORITY_SEAT}, so ${winnerName} wins.`;
  } else if (bothValid) {
    why = `The lowest valid bid wins a sealed-bid reverse auction, so ${winnerName} wins with ${step.bids[`seat${step.winnerSeat}`]}.`;
  } else {
    why = `${winnerName} placed the only valid bid, so it wins unopposed.`;
  }
  return `${opening} ${why} Profit ${step.profitPoints} points `
    + `(bid ${step.bids[`seat${step.winnerSeat}`]} - cost ${step.costPoints}), `
    + `capacity spent ${step.sizeUnits}.`;
}

/** Bot id sitting in a seat during a playing. */
export function botIdInSeat(duelLog, playingNumber, seat) {
  const playing = duelLog.playings[playingNumber - 1];
  return seat === 1 ? playing.seat1BotId : playing.seat2BotId;
}
