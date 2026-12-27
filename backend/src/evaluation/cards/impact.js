const { metrics, describe, miss } = require("./metrics");
const conditions = require("../parameters/card-conditions.json");
const upgrades = require("../../knowledge/upgrades");

// Presence is evidence of a possible trigger, not a guarantee of timing or frequency.
function dependencies(player, added) {
  const ids = (list) =>
    (list || [])
      .filter(Boolean)
      .map((x) => (typeof x === "string" ? x : x.id))
      .filter(Boolean);
  const owned = ids(player.deck).concat(ids(player.relics));
  const newIds = ids(added);
  const result = [];
  for (const { name, requires, sources, temporary } of conditions) {
    const addedSources = newIds.filter((x) => sources.includes(x));
    const consumers = newIds.filter((x) => requires.includes(x));
    if (addedSources.length)
      consumers.push(...owned.filter((x) => requires.includes(x)));
    if (!consumers.length) continue;
    const existing = owned.filter((x) => sources.includes(x));
    const potions = ids(player.potions).filter((x) => temporary.includes(x));
    result.push({
      name,
      consumers: [...new Set(consumers)],
      existing: [...new Set(existing)],
      addedSources,
      potions,
      status: existing.length
        ? "已有来源"
        : addedSources.length
          ? "本次补齐"
          : potions.length
            ? "仅药水临时提供"
            : "未识别到来源",
    });
  }
  return result;
}

function indicators(m) {
  return {
    size: m.size,
    sampleSize: m.sampleSize,
    damage: m.damage,
    block: m.block,
    draw: m.draw,
    weakSources: m.weakSources,
    averageCost: m.averageCost,
    multipleHighCost: m.multipleHighCost,
    noAttack: m.noAttack,
    noRecognizedBlock: m.noRecognizedBlock,
    noDrawSource: m.size ? miss(m.size, m.drawSources, m.sampleSize) : null,
    fixedPowerCost: m.fixedPowerCost,
    innate: m.innate,
  };
}
function difference(base, after) {
  const result = {};
  for (const [k, v] of Object.entries(after)) {
    if (v === base[k]) continue;
    result[k] =
      Number.isFinite(v) && Number.isFinite(base[k])
        ? Number((v - base[k]).toFixed(5))
        : null;
  }
  return result;
}
function generated(c, description) {
  if (c.id !== "BLADE_DANCE") return;
  const text = description
    .replace(/\{(\w+)(?::[^{}]+)?\}/g, (token, k) => c.variables?.[k] ?? token)
    .replace(/\[[^\]]+\]/g, "");
  const count = Number(
    text.match(/(?:添加|Add)\s*(\d+)\s*(?:张小刀|Shivs?)/i)?.[1],
  );
  const shiv = describe({ id: "SHIV" });
  if (count && shiv.effects.damage)
    return {
      id: "SHIV",
      count,
      costEach: shiv.cost,
      damageEach: shiv.effects.damage,
      totalDamage: count * shiv.effects.damage,
    };
}
function evidence(c, deck) {
  const info = describe(c);
  const upgrade = upgrades.get(c.id);
  const description =
    c.description ||
    (c.upgradeLevel
      ? upgrade?.after.description
      : upgrade?.before.description) ||
    info.description ||
    "";
  const reconsider =
    info.type === "Power" ||
    /每当|每回合|本场战斗中|whenever|each turn/i.test(description);
  return {
    id: c.id,
    name: info.name || c.id || "未知牌",
    copies: c.id ? deck.filter((x) => x.id === c.id).length : null,
    type: info.type,
    cost: info.cost,
    level: info.upgrade,
    target: info.target,
    generated: generated(c, description),
    variables: c.variables,
    enchantment: c.enchantmentId,
    coverage: info.coverage,
    source: info.source,
    description,
    keywords: info.keywords,
    effects: info.effects,
    upgrade:
      !info.upgrade && c.canUpgrade !== false ? upgrade?.summary : undefined,
    note: !info.upgrade ? upgrade?.note : undefined,
    reconsider,
  };
}
// Compute base metrics once per snapshot. Only hypothetical copies enter metrics;
// no mutation of the current deck, tracker, strategic memory or model cache.
function evaluator(player) {
  if (!Array.isArray(player?.deck)) return null;
  const base = indicators(metrics(player));
  function add(cards) {
    const after = cards.length
      ? indicators(metrics({ ...player, deck: player.deck.concat(cards) }))
      : base;
    const details = cards.map((c) => evidence(c, player.deck));
    const conditions = dependencies(player, cards);
    const warnings = [];
    if (details.some((c) => c.coverage !== "full"))
      warnings.push("条件或特殊效果未完全计入直接数值");
    if (details.some((c) => c.source === "unknown"))
      warnings.push("缺少牌面信息，无法完整判断");
    const reviewDirection =
      details.some((c) => c.reconsider) ||
      conditions.some((c) => c.status === "本次补齐");
    if (reviewDirection) warnings.push("复核构筑方向及启动条件");
    return {
      cards: details,
      after,
      delta: difference(base, after),
      conditions,
      reviewDirection,
      warnings,
    };
  }
  return { base, add };
}
module.exports = { evaluator, evidence };
