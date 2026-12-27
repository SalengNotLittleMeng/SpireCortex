module.exports = function submit(actionId, routeId = null) {
  return {
    decision: { actionId, reason: "验证模型自主选择" },
    strategy: {
      currentObjective: "分析首次商店机会",
      validUntil: "首家商店",
      deck: {
        assessment: Object.fromEntries(
          ["damage", "defense", "startup", "consistency", "ceiling"].map(
            (k) => [k, { status: "未知", evidence: [], concerns: [] }],
          ),
        ),
        currentProblems: [],
        developmentPriorities: [],
        acceptableTradeoffs: [],
      },
      route: { routeId, milestone: "商店" },
      resources: { goldReserve: 123, potions: "按需", hp: "按战况判断" },
      risk: "评估后决定",
    },
    monitoring: {
      hypotheses: [
        { claim: "可在商店补强", status: "PENDING", evidence: "等待商品可见" },
      ],
      reviewConditions: ["进入商店"],
    },
  };
};
