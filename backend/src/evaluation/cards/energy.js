const { profile } = require("./draw");
const round = (n) => Number(n.toFixed(5));

function supply(player) {
  const seal = player.relics?.some((r) => (r?.id ?? r) === "SEAL_OF_GOLD");
  const turns = Number.isFinite(player.gold)
    ? Math.floor(Math.max(0, player.gold) / 3)
    : null;
  return {
    baseEnergy: 3,
    effectiveEnergy: !seal ? 3 : turns == null ? null : turns > 0 ? 4 : 3,
    ...(seal ? { sealOfGoldTurns: turns, goldCostPerTurn: 3 } : {}),
    scope: "仅计基础3与黄金印，其他供能另核。可支付回合假定无其他收支。",
  };
}

// Group identical costs, weighting each multiset by its number of physical hands.
function cost(c) {
  if (c.keywords?.some((k) => /^(Unplayable|不能被打出|无法打出)$/i.test(k)))
    return -1;
  return Number.isInteger(c.cost) && c.cost >= 0 ? Math.min(5, c.cost) : -1;
}
function hands(deck, draw) {
  const counts = Array(7).fill(0);
  for (const c of deck) counts[c + 1]++;
  const result = [];
  const cards = [];
  function visit(i, left, weight) {
    if (!left) {
      result.push({ cards: [...cards], weight });
      return;
    }
    if (i === counts.length) return;
    const start = cards.length;
    let ways = 1;
    for (let n = 0; n <= Math.min(left, counts[i]); n++) {
      if (n) {
        ways = (ways * (counts[i] - n + 1)) / n;
        if (i) cards.push(i - 1);
      }
      visit(i + 1, left - n, weight * ways);
    }
    cards.length = start;
  }
  visit(0, Math.min(draw, deck.length), 1);
  return result;
}
function playable(cards, energy) {
  let count = 0;
  for (const c of cards) {
    if (c > energy) break;
    energy -= c;
    count++;
  }
  return count;
}
function measure(sample, energy, candidate) {
  let total = 0,
    conflict = 0,
    max = 0,
    spent = 0,
    remaining = 0,
    lost = 0;
  const force = candidate >= 0 && candidate <= energy;
  for (const { cards, weight } of sample) {
    const hand =
      candidate >= 0 ? [...cards, candidate].sort((a, b) => a - b) : cards;
    const count = playable(hand, energy);
    let high = 0,
      sum = 0,
      bits = 1;
    for (const c of hand) {
      if (c >= 2) {
        high++;
        sum += c;
      }
      bits |= bits << c;
    }
    let used = energy;
    while (!(bits & (1 << used))) used--;
    total += weight;
    if (high >= 2 && sum > energy) conflict += weight;
    spent += used * weight;
    max += count * weight;
    if (force) {
      const other = playable(cards, energy - candidate);
      remaining += other * weight;
      lost += (count - 1 - other) * weight;
    }
  }
  return {
    highCostConflictRate: conflict / total,
    maxPlayableCards: max / total,
    energyUtilization: spent / (total * energy),
    ...(force
      ? { otherPlayable: remaining / total, actionsLost: lost / total }
      : {}),
  };
}
function economy(player, rows, supplyNow) {
  const draw = profile(player);
  if (draw.randomCosts) return { unavailable: "随机费用，固定费估算不适用" };
  const { describe } = require("./metrics");
  const deck = player.deck.map((c) => cost(describe(c)));
  function scenario(energy, size) {
    const base = measure(hands(deck, size), energy);
    const others = hands(deck, size - 1);
    const p = Math.min(1, size / (deck.length + 1));
    const cache = new Map();
    const candidates = [];
    for (const row of rows) {
      if (row.skip) continue;
      const c = cost(row.cards[0]);
      if (!cache.has(c)) {
        const forced = measure(others, energy, c);
        const delta = {};
        for (const k of Object.keys(base))
          delta[k] = round(p * (forced[k] - base[k]));
        cache.set(c, {
          delta,
          otherPlayable:
            forced.otherPlayable == null ? null : round(forced.otherPlayable),
          actionsLost:
            forced.actionsLost == null ? null : round(forced.actionsLost),
        });
      }
      candidates.push({ actionId: row.actionId, ...cache.get(c) });
    }
    return {
      draw: size,
      baseline: Object.fromEntries(
        Object.entries(base).map(([k, v]) => [k, round(v)]),
      ),
      candidates,
    };
  }
  const regular = require("./draw").regularDraw(player);
  return (
    supplyNow.effectiveEnergy == null ? [3, 4] : [supplyNow.effectiveEnergy]
  ).map((energy) => ({
    energy,
    regular: scenario(energy, regular),
    ...(regular !== draw.opening
      ? { opening: scenario(energy, draw.opening) }
      : {}),
  }));
}
module.exports = { supply, economy };
