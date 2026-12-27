const graph = require("./graph");
const { forecastBatch } = require("../../evaluation/combat-prediction");

// 在路线枚举前批量预测。无模型时仅计算一次共享路线，不制造候选间的数值差异。
module.exports = async function compare(state, choices, provider) {
  const prediction = await forecastBatch(
    choices.map((c) => c.state),
    provider,
  );
  const shared = !prediction.rows;
  const groups = (shared ? [{ state }] : choices).map(
    ({ actionId, state: source }, i) => {
      const forecast = prediction.rows?.[i];
      const result = graph(source, source.combatPower, { forecast });
      return {
        candidateId: actionId,
        expectedLoss: forecast?.means,
        source:
          forecast?.version ??
          result?.simulation?.parameterSource ??
          "无可用战斗估计",
        limited: result?.limited,
        routes: (result?.routes ?? [])
          .slice(0, 3)
          .map((r) => ({ ...r, candidateId: actionId })),
      };
    },
  );
  return {
    shared,
    reason: prediction.reason,
    choices: choices.map(({ actionId, label }) => ({ actionId, label })),
    groups,
  };
};
