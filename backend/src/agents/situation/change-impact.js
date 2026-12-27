const {
  deck,
  relic,
} = require("../../evaluation/parameters/change-weights.json");
const conditions = require("../../evaluation/parameters/card-conditions.json");
const cards = new Map(
  require("../../../data/knowledge/cards.json").map((c) => [c.id, c]),
);
const idOf = (value) => value.split("/")[0].replace(/^(CARD|RELIC)\./, "");

// 同名牌一进一出视为原牌修改。按副本配对，避免附魔、升级算作新增牌。
function unpaired(added, removed) {
  const out = removed.map(idOf),
    incoming = [];
  for (const id of added.map(idOf)) {
    const index = out.indexOf(id);
    if (index < 0) incoming.push(id);
    else out.splice(index, 1);
  }
  return { incoming, out };
}
function synergy(id, before, after) {
  let score = 0;
  for (const { requires, sources } of conditions) {
    const active = (items) =>
      requires.some((x) => items.has(x)) && sources.some((x) => items.has(x));
    if (!requires.includes(id) && !sources.includes(id)) continue;
    if (active(before) !== active(after)) return deck.core;
    if (active(after) || active(before)) score = deck.synergy;
  }
  return score;
}
function relicWeight(id) {
  if (relic.risks.includes(id)) return relic.risk;
  if (relic.engines.includes(id)) return relic.engine;
  if (relic.routes.includes(id)) return relic.route;
  if (relic.planningItems.includes(id)) return relic.planning;
  if (relic.resources.includes(id)) return relic.resource;
  return relic.ordinary;
}
function assess(category, added, removed, values, from) {
  const inventory = (key, items) =>
    new Set(
      [...items, ...(values[key === "DECK" ? "RELIC" : "DECK"] || [])].map(
        idOf,
      ),
    );
  const before = inventory(category, from),
    after = inventory(category, values[category]);
  if (category === "RELIC") {
    const base = Math.max(
      0,
      ...[...added, ...removed].map((x) =>
        Math.max(relicWeight(idOf(x)), synergy(idOf(x), before, after)),
      ),
    );
    return { base, reason: base >= relic.route ? "关键遗物变动" : "遗物变动" };
  }
  const { incoming, out } = unpaired(added, removed);
  let base = added.length > incoming.length ? deck.modify : 0;
  for (const id of [...incoming, ...out]) {
    const c = cards.get(id);
    const unique = before.has(id) !== after.has(id);
    let weight = deck.ordinary;
    if (
      out.includes(id) &&
      (c?.rarity === "基础" || /^(STRIKE|DEFEND)_/.test(id))
    )
      weight = deck.basicRemoval;
    else if (unique && deck.engines.includes(id)) weight = deck.engine;
    else if (unique && (deck.cores.includes(id) || c?.type === "诅咒"))
      weight = deck.core;
    else if (unique && c?.rarity === "稀有") weight = deck.synergy;
    base = Math.max(base, weight, synergy(id, before, after));
  }
  const reason =
    base >= deck.core
      ? "核心牌或体系变动"
      : base >= deck.synergy
        ? "协同或稀有牌变动"
        : incoming.length
          ? "常规补牌"
          : out.length
            ? "移除卡牌"
            : "升级或附魔";
  return { base, reason };
}
// 跨多次小变化累计净新增副本，排除重排、返还和原牌升级。
function additions(anchor, current) {
  return unpaired(current, anchor).incoming.length;
}
module.exports = { assess, additions };
