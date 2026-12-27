// Classify observed rooms, never use fixed floor numbers or the previous recommendation.
function phase(s) {
  const last = s.floorHistory?.at(-1);
  const room =
    last && (last.chapter == null || last.chapter === s.act - 1)
      ? last.room
      : null;
  const coord = s.currentCoord ?? s.actMap?.currentCoord;
  const boss = s.actMap?.secondBossCoord ?? s.actMap?.bossCoord;
  const atBoss =
    coord && boss && coord.row === boss.row && coord.col === boss.col;
  if (
    s.scene === "card_selection" &&
    s.data?.isCardReward === true &&
    !s.data.promptKey &&
    (room === "Boss" || (!room && atBoss && s.room === "combat"))
  )
    return "BOSS_REWARD";
  if (s.scene === "event" && room === "Ancient") return "ACT_START_ANCIENT";
  return null;
}
const instructions = {
  BOSS_REWARD:
    "章节Boss已击败。当前关卡已经结束，忽略战后残血、药水消耗、旧路线和眼前生存压力。只比较长期构筑、启动、一致性、上限、转型与跳过的价值。不调用地图、路线、模拟、历史或局面复核。routeId填null，resources.hp填不适用。",
  ACT_START_ANCIENT:
    "章节先古选择。初始生命是共同起点，禁止把满血或健康当成冒险理由。比较新地图的后续精英、普通战、火堆、商店和未来风险，衡量遗物整章累计代价与构筑收益。保留永久生命变化、真实选项代价，路线已按实际起点模拟。",
};
function blocked(phase, tool, args = {}) {
  if (!phase) return false;
  if (
    tool === "history" ||
    (tool === "reviewRewards" && args.mode === "SCENARIO")
  )
    return true;
  return (
    phase === "BOSS_REWARD" &&
    [
      "routes",
      "map",
      "simulate",
      "compareRewards",
      "compareEvent",
      "stats",
    ].includes(tool)
  );
}
// Keep actual inputs in the audit log and simulation; redact only model-facing copies.
function project(value, phase) {
  if (!phase) return value;
  const hidden = new Set([
    "hp",
    "hpMargin",
    "currentHp",
    "recentHp",
    "HEALTH",
    "reviewLoss",
    "strategyLoss",
    "prediction",
  ]);
  if (phase === "BOSS_REWARD")
    for (const k of ["potions", "maxHp", "comparison"]) hidden.add(k);
  return JSON.parse(
    JSON.stringify(value, (k, v) => (hidden.has(k) ? undefined : v)),
  );
}
module.exports = { phase, instructions, blocked, project };
