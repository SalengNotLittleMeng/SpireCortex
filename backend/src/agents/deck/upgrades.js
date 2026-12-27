// Static upgrade.cost is the final cost. Other numeric changes are signed deltas.
// "cards" may be generated or exhausted cards. Only label draw when text confirms it.
const upgrades = require("../../knowledge/upgrades");
const library = new Map(
  require("../../../data/knowledge/cards.json").map((c) => [c.id, c]),
);
function selection(s) {
  return (
    s.scene === "card_selection" &&
    !s.data.isCardReward &&
    (s.data.screen === "NDeckUpgradeSelectScreen" ||
      s.data.promptKey === "TO_UPGRADE")
  );
}
function describe(ref) {
  const d = ref.upgrade;
  const entry = upgrades.get(ref.id);
  const benefits = [];
  if (Number.isFinite(d.cost) && Number.isFinite(ref.cost) && d.cost < ref.cost)
    benefits.push("启动");
  if (d.add_innate || d.energy) benefits.push("启动");
  if (
    d.add_retain ||
    entry.changes.some((x) => x.field === "draw") ||
    d.remove_ethereal
  )
    benefits.push("稳定性");
  if (
    d.block ||
    d.weak ||
    d.strengthloss ||
    ref.id === "MALAISE" ||
    d.dexterity ||
    d.intangiblepower
  )
    benefits.push("防御");
  if (
    d.damage ||
    d.vulnerable ||
    d.shivs ||
    d.poison ||
    d.accuracypower ||
    entry.changes.some((x) => x.label.includes("小刀"))
  )
    benefits.push("输出");
  if (ref.type === "能力" || d.remove_exhaust || d.strength)
    benefits.push("上限");
  if (!benefits.length || d.description_changed) benefits.push("机制");
  return {
    benefits: [...new Set(benefits)],
    delta: d,
    before: entry.before.description,
    after: entry.after.description,
    source: entry.source,
    note: entry.note,
    reason: entry.summary,
    costBefore: ref.cost,
  };
}
const changes = new Map(
  [...library.values()]
    .filter((c) => upgrades.has(c.id))
    .map((c) => [c.id, describe(c)]),
);

// Keep one representative per equivalent upgrade, giving distinct problems a slot first.
function shortlist(state, metrics) {
  const selecting = selection(state);
  const available = new Map();
  if (selecting) {
    const actions = new Map(
      state.actions
        .filter((a) => a.cmd.type === "select_card")
        .map((a) => [a.cmd.cardIndex, a.id]),
    );
    for (const c of state.data.cards || [])
      if (actions.has(c.index) && c.instanceId)
        available.set(c.instanceId, {
          id: c.id,
          actionId: actions.get(c.index),
        });
  }
  const pool = new Map();
  for (const c of state.player.deck || []) {
    const choice = available.get(c.instanceId);
    if (selecting && (!choice || choice.id !== c.id)) continue;
    if (c.canUpgrade === false || c.upgradeLevel > 0) continue;
    const spec = changes.get(c.id);
    if (!spec) continue;
    const key = JSON.stringify([c.id, c.enchantmentId || ""]);
    if (pool.has(key)) continue;
    const ref = library.get(c.id);
    pool.set(key, {
      id: c.id,
      instanceId: c.instanceId,
      name: c.name || ref.name,
      actionId: choice?.actionId,
      ...spec,
      before: c.description || spec.before,
    });
  }
  const priorities = [];
  if (metrics.multipleHighCost > 0.25) priorities.push("启动");
  if (metrics.noRecognizedBlock > 0.3) priorities.push("防御");
  if (metrics.noAttack > 0.3) priorities.push("输出");
  if (!metrics.drawSources) priorities.push("稳定性");
  priorities.push("启动", "稳定性", "机制", "上限", "输出", "防御");
  const all = [...pool.values()].sort(
    (a, b) =>
      Number(/^(STRIKE|DEFEND)_/.test(a.id)) -
      Number(/^(STRIKE|DEFEND)_/.test(b.id)),
  );
  const selected = new Set();
  for (const port of new Set(priorities)) {
    const item = all.find((x) => x.benefits.includes(port) && !selected.has(x));
    if (item) selected.add(item);
  }
  return [...new Set([...selected, ...all])].slice(0, 5);
}
function order(pool = [], review) {
  const remaining = new Set(pool),
    items = [];
  for (const r of review?.upgrades || []) {
    const match = pool.find((c) => c.instanceId === r.instanceId);
    if (match && match.instanceId && remaining.delete(match))
      items.push({ ...match, rationale: r.reason });
  }
  return [...items, ...remaining];
}
module.exports = { shortlist, selection, order };
