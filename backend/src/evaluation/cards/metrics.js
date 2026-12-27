const upgrades = require("../../knowledge/upgrades");
const cards = new Map(
  require("../../../data/knowledge/cards.json").map((c) => [c.id, c]),
);
const relics = new Map(
  require("../../../data/knowledge/relics.json").map((r) => [r.id, r]),
);
const types = {
  攻击: "Attack",
  技能: "Skill",
  能力: "Power",
  诅咒: "Curse",
  状态: "Status",
};

// 从完整牌堆均匀无放回抽取，按遗物修正抽数，不模拟固有、抽牌链和出牌顺序。
function miss(n, k, draw = 5) {
  let p = 1;
  for (let i = 0; i < Math.min(n, draw); i++)
    p *= Math.max(0, n - k - i) / (n - i);
  return p;
}
function describe(c) {
  const ref = cards.get(c.id);
  const upgraded = c.upgradeLevel === 1 ? upgrades.get(c.id)?.after : null;
  const description =
    c.description ||
    (c.upgradeLevel ? upgraded?.description : ref?.description) ||
    "";
  const type = c.type || ref?.type;
  // 只替换文本中明确引用的变量，不能把条件牌上的 Damage 当成无条件伤害。
  const text = description
    .replace(/\{(\w+)(?::[^{}]+)?\}/g, (token, key) =>
      Number.isFinite(c.variables?.[key]) ? String(c.variables[key]) : token,
    )
    .replace(/\[[^\]]+\]/g, "")
    .trim();
  // 只识别从句首开始的完整直接效果。遇到复杂语义就停止，避免把条件奖励重复算入。
  let rest = text;
  const effects = {};
  const patterns = {
    damage: /^(?:造成\s*(\d+)\s*点伤害|Deal (\d+) damage)[。.]/i,
    block: /^(?:获得\s*(\d+)\s*点格挡|Gain (\d+) Block)[。.]/i,
    draw: /^(?:抽\s*(\d+)\s*张牌|Draw (\d+) cards?)[。.]/i,
    weak: /^(?:给予\s*(\d+)\s*层虚弱|Apply (\d+) Weak)[。.]/i,
  };
  while (rest) {
    const entry = Object.entries(patterns).find(([, re]) => re.test(rest));
    if (!entry) break;
    const [name, re] = entry,
      m = rest.match(re);
    effects[name] = (effects[name] || 0) + Number(m[1] ?? m[2]);
    rest = rest.slice(m[0].length).trim();
  }
  const keywords = c.keywords || upgraded?.keywords || ref?.keywords || [];
  const coverage = !Object.keys(effects).length
    ? "unresolved"
    : rest || keywords.length || c.enchantmentId
      ? "partial"
      : "full";
  return {
    id: c.id,
    name: c.name || ref?.name,
    type: types[type] || type || "unknown",
    cost: c.cost ?? upgraded?.cost ?? ref?.cost ?? "?",
    upgrade: c.upgradeLevel ?? 0,
    target: c.targetType || ref?.target,
    keywords,
    effects,
    coverage,
    source: c.description ? "game" : description ? "library" : "unknown",
    ...(coverage === "full"
      ? {}
      : { description, variables: c.variables, enchantment: c.enchantmentId }),
  };
}
// Only immutable structural inputs. Rebuild upgrade targets, HP-dependent
// forecasts and current action IDs outside this cache on every observation.
const recent = new Map();
function metrics(player) {
  const key = JSON.stringify([player.deck, player.relics]);
  if (recent.has(key)) return structuredClone(recent.get(key));
  const result = calculate(player);
  if (recent.size >= 16) recent.delete(recent.keys().next().value);
  recent.set(key, structuredClone(result));
  return result;
}
function calculate(player) {
  const list = (player.deck || []).map(describe),
    n = list.length;
  const count = (fn) => list.filter(fn).length;
  const distribution = (fn) =>
    list.reduce((a, c) => {
      const k = fn(c);
      a[k] = (a[k] || 0) + 1;
      return a;
    }, {});
  const fixed = list.filter((c) => Number.isInteger(c.cost) && c.cost >= 0);
  const sum = (items, fn) => items.reduce((a, c) => a + fn(c), 0);
  const total = (key) => sum(list, (c) => c.effects[key] || 0);
  function efficiency(key) {
    const paid = fixed.filter((c) => c.cost > 0 && c.effects[key]);
    return paid.length
      ? sum(paid, (c) => c.effects[key]) / sum(paid, (c) => c.cost)
      : null;
  }
  const drawProfile = require("./draw").profile(player);
  const sampleSize = Math.min(n, drawProfile.opening);
  const attacks = count((c) => c.type === "Attack"),
    block = count((c) => c.effects.block > 0);
  const high = count((c) => c.cost >= 2);
  const groups = new Map();
  for (const c of list) {
    const key = JSON.stringify(c);
    if (!groups.has(key)) groups.set(key, { ...c, count: 0 });
    groups.get(key).count++;
  }
  return {
    size: n,
    attacks,
    types: distribution((c) => c.type),
    costs: distribution((c) => c.cost),
    upgraded: count((c) => c.upgrade > 0),
    averageCost: fixed.length ? sum(fixed, (c) => c.cost) / fixed.length : null,
    damage: total("damage"),
    block: total("block"),
    blockCards: block,
    draw: total("draw"),
    drawSources: count((c) => c.effects.draw > 0),
    weakSources: count((c) => c.effects.weak > 0),
    damagePerPaidEnergy: efficiency("damage"),
    blockPerPaidEnergy: efficiency("block"),
    lowCostDamage: count(
      (c) => c.cost >= 0 && c.cost <= 1 && c.effects.damage > 0,
    ),
    lowCostBlock: count(
      (c) => c.cost >= 0 && c.cost <= 1 && c.effects.block > 0,
    ),
    fixedPowerCost: sum(
      fixed.filter((c) => c.type === "Power"),
      (c) => c.cost,
    ),
    retain: count(
      (c) => c.keywords.includes("Retain") || c.keywords.includes("保留"),
    ),
    unplayable: count(
      (c) =>
        c.keywords.includes("Unplayable") || c.keywords.includes("不能被打出"),
    ),
    // 仅作为特殊机制线索，不能据此推算实际触发次数。
    mentions: {
      discard: count((c) => /弃掉|弃牌|discard/i.test(c.description || "")),
      energy: count((c) => /能量|energy/i.test(c.description || "")),
      repeated: count((c) =>
        /每当|每回合|whenever|each turn/i.test(c.description || ""),
      ),
    },
    areaTargets: count((c) => c.target === "AllEnemies"),
    innate: count(
      (c) => c.keywords.includes("Innate") || c.keywords.includes("固有"),
    ),
    exhaust: count(
      (c) => c.keywords.includes("Exhaust") || c.keywords.includes("消耗"),
    ),
    sampleSize,
    drawProfile,
    noAttack:
      n && !list.some((c) => c.type === "unknown")
        ? miss(n, attacks, sampleSize)
        : null,
    noRecognizedBlock: n ? miss(n, block, sampleSize) : null,
    multipleHighCost: n
      ? Math.max(
          0,
          1 -
            miss(n, high, sampleSize) -
            (high
              ? ((sampleSize * high) / n) *
                miss(n - 1, high - 1, sampleSize - 1)
              : 0),
        )
      : null,
    coverage: distribution((c) => c.coverage),
    cards: [...groups.values()],
    relicDetails: (player.relics || []).filter(Boolean).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description || relics.get(r.id)?.description || "",
    })),
  };
}
module.exports = { metrics, miss, describe };
