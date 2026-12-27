const BaseAgent = require("../base.agent");
const config = require("../../evaluation/parameters");
const limits = require("../../evaluation/parameters/rest.json");

const relics = require("./relics");
const options = require("./options");
class RestAgent extends BaseAgent {
  score(action) {
    return action.cmd.type === "rest_option" ? 50 : 0;
  }
  // Compare both actions on exactly the same route and random samples.
  // Until an upgrade model is validated the smith column uses the unchanged deck.
  analyze({ state, map, deck }) {
    const choices = options(state);
    const tent = relics.evaluate(state, choices, deck);
    const heal = choices.find((c) => c.kind === "rest");
    const smith = choices.find((c) => c.kind === "smith");
    const upgrades = deck?.upgrades || [];
    const paths = (map?.routes || [])
      .filter((r) => r.checkpoint)
      .map((r) => ({
        index: r.index,
        category: r.category,
        routeId: r.routeId,
        ...r.checkpoint,
      }));
    const fallback =
      state.player.hp / state.player.maxHp < config.restThreshold;
    const recommendations = paths.length ? paths : [{ index: null }];
    const plans = recommendations.map((path) => {
      const risk = path.base?.risk;
      const reduction = risk - path.healed?.risk;
      const urgent =
        risk == null
          ? fallback
          : risk >= limits.highRisk && reduction >= limits.minimumRiskReduction;
      const fragile =
        risk > limits.safeRisk &&
        path.base.p10 <= 0 &&
        reduction >= limits.minimumRiskReduction;
      const decision = relics.decide({
        choices,
        heal,
        smith,
        deck,
        upgrades,
        tent,
        urgent: urgent || fragile,
      });
      return {
        index: path.index,
        ...decision,
        reason:
          decision.reason +
          (risk != null
            ? " · 近期模拟死亡占比 " +
              (risk * 100).toFixed(1) +
              "%" +
              (path.healed
                ? "，休息后 " + (path.healed.risk * 100).toFixed(1) + "%"
                : "")
            : " · 缺少路线预测"),
      };
    });
    return {
      choices,
      tent,
      paths,
      plans,
      upgrades,
      warnings: [
        "升级沿用当前卡组风险，未计入升级收益。模拟占比未经实战校准。",
        ...(choices.some((c) => c.maxHpGain)
          ? ["最大生命收益单列，未计入即时回血模拟。"]
          : []),
        ...(!paths.length ? ["缺少可用路线，规则按血量判断。"] : []),
        ...(paths.some((p) => p.healed?.risk >= limits.criticalRisk)
          ? ["休息后仍有高风险路线，考虑绕行。"]
          : []),
        ...(smith && !upgrades.length ? ["没有可确认的升级差异。"] : []),
        ...(choices.some((c) => c.kind === "special" && !c.ready)
          ? ["特殊选项请结合游戏说明判断。"]
          : []),
      ],
    };
  }
}
RestAgent.options = options;
module.exports = RestAgent;
