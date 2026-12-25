// Built-in BotArena bots. Every bot implements the same developer interface:
//
//   createDecideBid(duelSeed, seat, playingNumber) -> decideBid(visibleState)
//
// decideBid receives only what a bot may see (order size, ceiling, delivery
// cost, its own remaining capacity, its own score, orders remaining, seat)
// and returns an integer bid, or null to pass. All built-in bots are fully
// deterministic: Zufall-fix draws from a PRNG seeded by the duel seed, so
// replaying a duel from its seed reproduces every bid exactly.

import { createSeededRandom } from './sealed-bid-duel-engine.js';

function lowestProfitableBid(visible) {
  return visible.deliveryCostPoints + 1;
}
function canAfford(visible) {
  return visible.ownCapacityLeftUnits >= visible.orderSizeUnits;
}
function bidWithinCeiling(visible, wanted) {
  const bid = Math.min(visible.ceilingPoints, Math.max(lowestProfitableBid(visible), Math.round(wanted)));
  return bid > visible.deliveryCostPoints && bid <= visible.ceilingPoints ? bid : null;
}

/** Sprint — volume hunter: bids the minimum profitable price on everything. */
export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  family: 'Sprint',
  version: 'v1',
  tagline: 'Volume hunter — minimum profitable bid on every order it can carry.',
  createDecideBid() {
    return function sprintDecideBid(visible) {
      if (!canAfford(visible)) return null;
      return bidWithinCeiling(visible, lowestProfitableBid(visible));
    };
  },
};

/** Marge — margin keeper: only bids when the ceiling leaves real profit. */
export const margeBot = {
  id: 'marge',
  name: 'Marge',
  family: 'Marge',
  version: 'v1',
  tagline: 'Margin keeper — passes thin orders, bids for profit on rich ones.',
  createDecideBid() {
    return function margeDecideBid(visible) {
      if (!canAfford(visible)) return null;
      const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
      if (headroom < 6) return null; // not enough margin to bother
      return bidWithinCeiling(visible, visible.deliveryCostPoints + Math.ceil(headroom * 0.55));
    };
  },
};

/**
 * Taktik — adaptive: prices its remaining capacity against the orders still
 * to come. Capacity-rich late in the playing means bidding to win; capacity
 * scarce means charging more or passing small, thin orders.
 */
export const taktikBot = {
  id: 'taktik',
  name: 'Taktik',
  family: 'Taktik',
  version: 'v1',
  tagline: 'Adaptive — prices scarce capacity, spends freely when orders run out.',
  createDecideBid() {
    return function taktikDecideBid(visible) {
      if (!canAfford(visible)) return null;
      const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
      if (headroom < 1) return null;
      const ordersLeft = visible.ordersRemainingAfterThis + 1;
      const capacityPerOrderLeft = visible.ownCapacityLeftUnits / ordersLeft;
      // Scarce capacity (under ~1 unit per remaining order) is precious:
      // demand a bigger slice of the headroom, and skip thin orders.
      if (capacityPerOrderLeft < 0.8 && headroom < 5) return null;
      const scarcityPremium = capacityPerOrderLeft >= 2 ? 0
        : capacityPerOrderLeft >= 1.2 ? 0.15
        : capacityPerOrderLeft >= 0.8 ? 0.3 : 0.45;
      const endgameDiscount = visible.ordersRemainingAfterThis <= 4 ? 0.2 : 0;
      const share = Math.max(0, 0.25 + scarcityPremium - endgameDiscount);
      return bidWithinCeiling(visible, visible.deliveryCostPoints + 1 + Math.floor(headroom * share));
    };
  },
};

/** Zufall-fix — seeded randomness: same seed, same "random" bids, forever. */
export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  family: 'Zufall-fix',
  version: 'v1',
  tagline: 'Seeded dice — passes sometimes, bids anywhere in range, always replayable.',
  createDecideBid(duelSeed, seat, playingNumber) {
    const random = createSeededRandom(`zufall-fix:${duelSeed}:seat${seat}:playing${playingNumber}`);
    return function zufallFixDecideBid(visible) {
      const roll = random();
      if (!canAfford(visible)) return null;
      if (roll < 0.25) return null; // passes about a quarter of orders
      const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
      if (headroom < 1) return null;
      return bidWithinCeiling(visible, visible.deliveryCostPoints + 1 + Math.floor(random() * headroom));
    };
  },
};

/**
 * Tuned v2 variants, used by the version-comparison screen: same family,
 * one parameter changed, so a developer can measure what the tweak bought
 * against the same opponents on the same seed.
 */
export const sprintV2Bot = {
  id: 'sprint-v2',
  name: 'Sprint v2',
  family: 'Sprint',
  version: 'v2',
  tagline: 'Sprint, but stops wasting capacity on 5-unit orders with thin ceilings.',
  createDecideBid() {
    return function sprintV2DecideBid(visible) {
      if (!canAfford(visible)) return null;
      const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
      if (visible.orderSizeUnits >= 5 && headroom < 4) return null;
      return bidWithinCeiling(visible, lowestProfitableBid(visible));
    };
  },
};

export const margeV2Bot = {
  id: 'marge-v2',
  name: 'Marge v2',
  family: 'Marge',
  version: 'v2',
  tagline: 'Marge, greedier: only rich orders, and asks 75% of the headroom.',
  createDecideBid() {
    return function margeV2DecideBid(visible) {
      if (!canAfford(visible)) return null;
      const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
      if (headroom < 8) return null;
      return bidWithinCeiling(visible, visible.deliveryCostPoints + Math.ceil(headroom * 0.75));
    };
  },
};

export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik v2',
  family: 'Taktik',
  version: 'v2',
  tagline: 'Taktik that charges more for scarce capacity and skips thin orders.',
  createDecideBid() {
    return function taktikV2DecideBid(visible) {
      if (!canAfford(visible)) return null;
      const headroom = visible.ceilingPoints - visible.deliveryCostPoints;
      if (headroom < 1) return null;
      const ordersLeft = visible.ordersRemainingAfterThis + 1;
      const capacityPerOrderLeft = visible.ownCapacityLeftUnits / ordersLeft;
      if (headroom < 5) return null;
      const share = capacityPerOrderLeft >= 1.5 ? 0.45
        : capacityPerOrderLeft >= 1 ? 0.6
        : capacityPerOrderLeft >= 0.7 ? 0.75 : 0.9;
      return bidWithinCeiling(visible, visible.deliveryCostPoints + 1 + Math.floor(headroom * share));
    };
  },
};

export const BUILT_IN_BOTS = [sprintBot, margeBot, taktikBot, zufallFixBot];

/** Every selectable version for the comparison screen (v1s and tuned v2s). */
export const BOT_VERSIONS = [sprintBot, sprintV2Bot, margeBot, margeV2Bot, taktikBot, taktikV2Bot, zufallFixBot];

/** The three fixed opponents every version is measured against. */
export const COMPARISON_OPPONENTS = [sprintBot, margeBot, zufallFixBot];

export function findBotById(botId, extraBots = []) {
  return [...BUILT_IN_BOTS, ...extraBots].find((bot) => bot.id === botId) ?? null;
}
