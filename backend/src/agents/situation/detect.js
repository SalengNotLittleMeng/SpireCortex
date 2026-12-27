const cfg = require("../../evaluation/parameters/situation");
const ids = (items) =>
  items
    ?.map((x) => x?.id ?? x)
    .filter((x) => typeof x === "string")
    .sort();
const role = (id) =>
  Object.keys(cfg.roles).find((k) => cfg.roles[k].includes(id)) ?? id;
// Compare multisets so slot swaps and deck reordering never create events.
function minus(a, b) {
  const remaining = [...b];
  return a.filter((x) => {
    const i = remaining.indexOf(x);
    if (i < 0) return true;
    remaining.splice(i, 1);
    return false;
  });
}
function sample(state, previous) {
  const { player: p, scene, actMap } = state;
  const coord = actMap?.currentCoord;
  const result = {};
  if (p.maxHp > 0 && Number.isFinite(p.hp)) {
    const ratio = p.hp / p.maxHp;
    let tier = previous.HEALTH?.tier ?? 0;
    while (ratio <= cfg.enter[tier]) tier++;
    while (tier > 0 && ratio >= cfg.exit[tier - 1]) tier--;
    result.HEALTH = { hp: p.hp, max: p.maxHp, tier };
  }
  if (Number.isFinite(p.gold)) result.ECONOMY = p.gold;
  if (p.deck)
    result.DECK = p.deck
      .map((c) => [c.id ?? c, c.upgradeLevel ?? 0, c.enchantmentId].join("/"))
      .sort();
  if (p.relics) result.RELIC = ids(p.relics);
  // Allow replacement drops to settle before counting ordinary potion expenditure.
  if (p.potions) {
    const potions = ids(p.potions);
    if (
      !["rewards", "card_selection"].includes(scene) ||
      !previous.POTION ||
      minus(previous.POTION, potions).includes("FAIRY_IN_A_BOTTLE")
    )
      result.POTION = potions;
  }
  if (coord?.row != null && coord.col != null)
    result.ROUTE = coord.row + ":" + coord.col;
  return result;
}
function detect(category, from, to, values, path, scene) {
  switch (category) {
    case "HEALTH": {
      const loss = from.hp - to.hp,
        escalation = to.tier > from.tier;
      const major =
        loss >= cfg.largeLoss * from.max || (escalation && to.tier >= 2);
      return {
        loss,
        risk: 1 - to.hp / to.max,
        reason: escalation
          ? "血线恶化"
          : loss > 0
            ? "净损血"
            : loss < 0
              ? "回血"
              : "生命上限变化",
        base: major
          ? 0.95
          : escalation
            ? 0.65
            : loss > 0
              ? Math.min(0.9, 0.18 + 0.1 * to.tier + (loss / from.max) * 2)
              : 0.25,
        major,
      };
    }
    case "POTION": {
      const lost = minus(from.map(role), to.map(role));
      const relics = values.RELIC || [];
      const supply =
        !relics.includes("SOZU") &&
        (cfg.combatSupply.some((id) => relics.includes(id)) ||
          (scene === "rest" && relics.includes("TINY_MAILBOX")));
      const major = lost.includes("EMERGENCY");
      return {
        lost,
        supply,
        major,
        reason: major
          ? "失去复活保障"
          : lost.length
            ? "药水能力减少"
            : "药水补充或替换",
        base: major
          ? 1
          : !lost.length
            ? 0.15
            : supply
              ? 0.25
              : !to.length
                ? 0.75
                : 0.5,
      };
    }
    case "ROUTE": {
      const major = !!path?.length && !path.includes(to);
      return {
        major,
        reason: major ? "偏离计划路线" : "路线推进",
        base: major ? 0.9 : 0.05,
      };
    }
    case "ECONOMY":
      return {
        reason: to < from ? "金币消耗" : "金币增加",
        base: Math.min(0.65, Math.abs(to - from) / 200),
      };
    default: {
      const added = minus(to, from),
        removed = minus(from, to);
      return {
        added,
        removed,
        ...require("./change-impact").assess(
          category,
          added,
          removed,
          values,
          from,
        ),
      };
    }
  }
}
module.exports = { sample, detect };
