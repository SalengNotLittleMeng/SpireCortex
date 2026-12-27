// Offline derivation. Keep imported facts intact; never infer per-play totals from raw deltas.
const fs = require("node:fs");
const path = require("node:path");
const folder = path.resolve(__dirname, "../backend/data/knowledge");
const notes = require("../backend/data/knowledge/upgrade-notes.json");
const keywordOps = {
  add_innate: "固有",
  add_retain: "保留",
  remove_exhaust: "消耗",
  remove_ethereal: "虚无",
};
const counts = {
  PURITY: "消耗上限",
  DUAL_WIELD: "复制",
  BLADE_DANCE: "小刀",
  BLADE_OF_INK: "墨影小刀",
  CLOAK_AND_DAGGER: "小刀",
  UP_MY_SLEEVE: "小刀",
  CATASTROPHE: "随机打出",
  BEAT_DOWN: "随机打出",
  NEOWS_FURY: "弃牌回收",
  METAMORPHOSIS: "生成攻击牌",
  JACK_OF_ALL_TRADES: "生成无色牌",
};
const labels = {
  damage: "伤害",
  block: "格挡",
  energy: "能量",
  weak: "虚弱",
  vulnerable: "易伤",
  poison: "中毒",
  repeat: "次数",
  shivs: "小刀",
  strength: "力量",
  strengthloss: "力量削减",
  dexterity: "敏捷",
  intangiblepower: "无实体",
  accuracypower: "小刀伤害",
  skills: "技能牌数量",
  poisonperturn: "每回合中毒",
  gold: "金币",
  thornspower: "荆棘",
  accelerant: "额外中毒触发",
  extradamage: "额外伤害",
  phantombladespower: "首把小刀额外伤害",
};
function build(c) {
  const d = c.upgrade;
  if (!d || !Object.keys(d).length) return null;
  const before = {
    cost: c.cost,
    keywords: c.keywords,
    description: c.description,
  };
  const after = {
    cost: d.cost ?? c.cost,
    keywords: [...c.keywords],
    description: c.upgradedDescription || c.description,
  };
  const changes = [];
  let incomplete = false;
  const add = (field, label, value) => changes.push({ field, label, value });
  let source = c.upgradedDescription ? "imported" : "unchangedText";
  // Corrections only for the known incomplete source strings.
  if (
    c.id === "BURST" &&
    after.description.includes("下[]张") &&
    d.skills === "+1"
  ) {
    after.description = after.description.replace("下[]张", "下2张");
    source = "derived";
  }
  if (
    c.id === "PRECISE_CUT" &&
    !c.upgradedDescription &&
    c.description.startsWith("造成13点伤害") &&
    d.calculationbase === "+3"
  ) {
    after.description = c.description.replace("造成13点伤害", "造成16点伤害");
    source = "derived";
  }
  for (const [field, value] of Object.entries(d)) {
    if (field === "cost") {
      add(field, "费用", c.cost + " → " + value);
      continue;
    }
    const word = keywordOps[field];
    if (word) {
      const plus = field.startsWith("add");
      after.keywords = plus
        ? [...new Set([...after.keywords, word])]
        : after.keywords.filter((k) => k !== word);
      add(field, plus ? "新增" : "移除", word);
      continue;
    }
    if (field === "cards") {
      const label =
        counts[c.id] || (/抽\d+张牌/.test(after.description) ? "抽牌" : "牌数");
      add(label === "抽牌" ? "draw" : field, label, value);
      if (c.id === "PREPARED") add("discard", "弃牌", value);
      continue;
    }
    if (field === "description_changed") continue;
    if (field === "calculationbase" && c.id === "PRECISE_CUT")
      add("damage", "基础伤害", value);
    else if (labels[field]) add(field, labels[field], value);
    else incomplete = true;
  }
  // Always retain the full wording for conditional, generated or multi-effect cards.
  const textChanged = before.description !== after.description;
  if (
    textChanged &&
    (incomplete ||
      !changes.length ||
      d.description_changed ||
      /升级过/.test(after.description))
  )
    add("text", "效果", after.description);
  if (!changes.length || !after.description || after.description.includes("[]"))
    throw Error("Missing upgrade detail: " + c.id);
  const summary = changes.map((x) => x.label + " " + x.value).join(" · ");
  return {
    id: c.id,
    name: c.name,
    pool: c.pool,
    before,
    after,
    changes,
    summary,
    source,
    note: notes[c.id] || null,
  };
}
function generate(cards) {
  const rows = cards.map(build).filter(Boolean);
  const ids = new Set(rows.map((r) => r.id));
  if (ids.size !== rows.length || Object.keys(notes).some((id) => !ids.has(id)))
    throw Error("Duplicate upgrade or unmatched note");
  fs.writeFileSync(
    path.join(folder, "upgrades.json"),
    JSON.stringify(rows, null, 2) + "\n",
  );
  return rows.length;
}
if (require.main === module)
  console.log(generate(require("../backend/data/knowledge/cards.json")));
module.exports = { generate, build };
