const { largeLoss, lowHp } = require("../evaluation/parameters/strategy");
const key = (c) => c && c.row + ":" + c.col;
const ids = (items) =>
  (items || [])
    .map((x) => x?.id ?? x)
    .sort()
    .join("|");
const cardKey = (c) =>
  JSON.stringify([c.id, c.upgradeLevel, c.enchantmentId, c.cost]);
const library = new Map(
  require("../../data/knowledge/cards.json").map((c) => [c.id, c]),
);
function topology(s) {
  return require("node:crypto")
    .createHash("sha256")
    .update(
      JSON.stringify(
        s.actMap?.nodes?.map((n) => [
          key(n.coord),
          n.type,
          n.children?.map(key),
        ]) || [],
      ),
    )
    .digest("hex");
}
function baseline(s) {
  const p = s.player;
  return {
    act: s.act,
    seed: s.seed,
    graph: topology(s),
    origin: key(s.currentCoord ?? s.actMap?.currentCoord),
    hp: p.hp,
    maxHp: p.maxHp,
    gold: p.gold,
    potions: ids(p.potions),
    relics: ids(p.relics),
    deck: (p.deck || []).map(cardKey),
  };
}
// A single routine common pickup can keep a plan. Unknown cards, powers,
// upgrades, removals and multiple additions require a fresh comparison.
function minor(deck, before) {
  const left = [...(deck || [])];
  for (const id of before) {
    const index = left.findIndex((c) => cardKey(c) === id);
    if (index < 0) return false;
    left.splice(index, 1);
  }
  if (!left.length) return true;
  const c = library.get(left[0].id);
  return (
    left.length === 1 &&
    c?.rarity === "普通" &&
    c.type !== "能力" &&
    !left[0].enchantmentId &&
    !left[0].upgradeLevel
  );
}
function action(s, id) {
  return s.actions.find(
    (a) =>
      a.cmd?.type === "select_map_node" &&
      key(s.map?.availableNodes?.[a.cmd.index]?.coord) === id,
  );
}
function cached(s, m) {
  const plan = m.activePlan,
    b = plan?.routeBaseline,
    path = plan?.routePath,
    p = s.player;
  if (
    !b ||
    !path?.length ||
    b.act !== s.act ||
    b.seed !== s.seed ||
    b.graph !== topology(s) ||
    !s.actMap?.nodes?.length
  )
    return;
  const here = key(s.currentCoord ?? s.actMap.currentCoord);
  if (!here) return;
  const at = path.indexOf(here);
  if (at < 0 && here !== b.origin) return;
  const remaining = path.slice(at + 1);
  const pick = action(s, remaining[0]);
  if (!pick || !remaining.length) return;
  const nodes = new Map(s.actMap.nodes.map((n) => [key(n.coord), n]));
  if (
    remaining.some(
      (id, i) =>
        !nodes.has(id) ||
        (i > 0 &&
          !nodes.get(remaining[i - 1]).children?.some((c) => key(c) === id)),
    )
  )
    return;
  const reserve = plan.strategy?.resources?.goldReserve;
  if (
    !Number.isFinite(p.hp) ||
    !Number.isFinite(b.hp) ||
    p.maxHp !== b.maxHp ||
    Math.abs(p.hp - b.hp) >= largeLoss ||
    p.hp / p.maxHp < lowHp !== b.hp / b.maxHp < lowHp ||
    !Number.isFinite(p.gold) ||
    !Number.isFinite(b.gold) ||
    p.gold < b.gold ||
    Math.abs(p.gold - b.gold) >= 75 ||
    (reserve != null && p.gold >= reserve !== b.gold >= reserve) ||
    ids(p.relics) !== b.relics ||
    ids(p.potions) !== b.potions ||
    !minor(p.deck, b.deck)
  )
    return;
  const channels = m.situation?.channels || {};
  if (Object.values(channels).some((c) => c.pending && c.priority >= 0.8))
    return;
  return { pick, path: remaining, label: "沿用战略路线" };
}
function consensus(s, result) {
  const rows = result.routes;
  if (
    !result.complete ||
    result.limited ||
    !result.simulation ||
    rows?.length !== 3
  )
    return;
  const id = rows[0].path?.[0],
    pick = action(s, id);
  if (
    !pick ||
    !rows.every(
      (r) =>
        r.path?.[0] === id &&
        r.actionId === pick.id &&
        Number.isFinite(r.projection?.risk),
    )
  )
    return;
  // Do not commit to later branches. Show the shared prefix only.
  let length = 1;
  while (
    rows[0].path[length] &&
    rows.every((r) => r.path[length] === rows[0].path[length])
  )
    length++;
  return {
    pick,
    path: rows[0].path.slice(0, length),
    label: "三条候选路线首步一致",
  };
}
function decision(s, fast, started, reports) {
  const { pick, path, label } = fast;
  return {
    pick,
    policy: "route",
    reason: label + " · " + path[0],
    ranked: s.actions,
    ms: Date.now() - started,
    planning: {
      engine: "RouteReuse",
      reports,
      selected: { actionId: pick.id, path, route: label },
      goal: label,
    },
  };
}
function forced(s, m) {
  const id = key(s.map?.availableNodes?.[s.actions[0]?.cmd?.index]?.coord);
  if (!id) return;
  return { path: cached(s, m)?.path ?? [id] };
}
module.exports = { baseline, cached, consensus, decision, key, forced };
