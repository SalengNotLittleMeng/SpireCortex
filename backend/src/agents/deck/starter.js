// Exact single-player Silent starter for the verified build. Only persistent
// structure is fixed. Event choices, route, HP and prediction remain live.
const expected = {
  STRIKE_SILENT: [5, 1, { Damage: 6 }],
  DEFEND_SILENT: [5, 1, { Block: 5 }],
  NEUTRALIZE: [1, 0, { Damage: 3, WeakPower: 1 }],
  SURVIVOR: [1, 1, { Block: 8 }],
};
const port = (status, evidence, concern) => ({
  status,
  evidence: [evidence],
  concerns: [concern],
});
const review = {
  assessment: {
    damage: port("偏弱", "5张打击和中和提供单体伤害", "缺乏高效攻击和群体输出"),
    defense: port("基础防御", "5张防御、生存者和中和", "高压回合依赖牌序"),
    startup: port("首轮较快", "蛇之戒指起手7张", "后续恢复5张"),
    consistency: port("一般", "基础卡费用较低", "没有主动过牌"),
    ceiling: port("偏低", "基础牌为固定数值", "缺少持续成长手段"),
  },
  primaryProblems: ["攻击效率偏低", "缺少群体输出"],
  constructionNeeds: ["低启动成本的有效输出"],
  potentialDirections: ["根据实际奖励保留构筑选择"],
  compensations: ["中和与生存者可缓解初期压力"],
  strategicWarnings: ["初始牌组基线，风险须结合路线与当前资源判断"],
  uncertainties: [],
};
module.exports = function starter(s) {
  const p = s.player;
  if (
    s.character !== "SILENT" ||
    s.act !== 1 ||
    s.playerCount !== 1 ||
    !/^v?0\.113\.1$/.test(s.gameVersion) ||
    p.deck?.length !== 12 ||
    p.relics?.length !== 1 ||
    p.relics[0]?.id !== "RING_OF_THE_SNAKE"
  )
    return;
  const counts = new Map();
  for (const c of p.deck) {
    const spec = expected[c.id];
    if (
      !Array.isArray(spec) ||
      c.upgradeLevel !== 0 ||
      c.enchantmentId ||
      c.cost !== spec[1] ||
      c.keywords?.length ||
      Object.entries(spec[2]).some(([k, n]) => c.variables?.[k] !== n)
    )
      return;
    counts.set(c.id, (counts.get(c.id) || 0) + 1);
  }
  if (Object.entries(expected).every(([id, [n]]) => counts.get(id) === n))
    return structuredClone(review);
};
