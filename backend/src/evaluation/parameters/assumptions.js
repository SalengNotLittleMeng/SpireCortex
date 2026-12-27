module.exports = {
  version: "codex-1131-2",
  gold: { normal: 15, elite: 30 },
  baseGrowth: 0.065,
  actRows: 16,
  uncertainty: 0.12,
  minPower: 0.2,
  lossSpread: 0.6,
  scoreWeights: { survival: 100, lowHp: 20, growth: 25 },
  samples: 500,
  nearSteps: 3,
  seed: 1024,
  // 每项依次为平均增量、均匀分布半宽。休息回血不提供成长。
  growth: {
    card: [0.065, 0.065],
    relic: [0.12, 0.1],
    upgrade: [0.07, 0.04],
    purchase: [0.15, 0.09],
  },
  dimensions: [
    "singleTarget",
    "aoe",
    "defense",
    "scaling",
    "burst",
    "consistency",
    "sustain",
    "acceleration",
  ],
  // 权重按上面的维度顺序排列，各行和为 1。
  encounters: {
    normal: [6, [0.25, 0.05, 0.2, 0.05, 0.15, 0.1, 0.1, 0.1]],
    group: [9, [0.05, 0.35, 0.2, 0.05, 0.1, 0.1, 0.05, 0.1]],
    elite: [19, [0.2, 0.05, 0.2, 0.15, 0.1, 0.1, 0.1, 0.1]],
    boss: [31, [0.15, 0.05, 0.2, 0.25, 0.05, 0.15, 0.1, 0.05]],
  },
  exponent: 1.5,
  unknownCombat: 0.25,
  groupChance: 0.32,
  potionBlock: 8,
  shopSpend: 125,
  healFraction: 0.3,
  restThreshold: 0.58,
  // 导入前按游戏版本、角色、难度、章节精确分组。禁止跨版本自动混用。
  cohorts: [],
};

