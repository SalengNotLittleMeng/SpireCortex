// One decision owns its own cache and limits. No paid calls on the rule path.
module.exports = {
  rounds: 5,
  shopCalls: 3,
  tools: 15,
  // 单次决策共享用量，包含卡组、商店、卡牌和战略。按供应商返回的实际用量检查。
  tokens: 100000,
  finalTokens: 25000,
  finalMs: 20000,
  contextChars: 64000,
  timeout: 120000,
  history: 12,
  largeLoss: 15,
  lowHp: 0.5,
};
