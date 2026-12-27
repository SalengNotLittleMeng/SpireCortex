const BaseAgent = require("../base.agent");
module.exports = class MapAgent extends BaseAgent {
  constructor(predictor = null) {
    super();
    this.predictor = predictor;
  }
  compare(state, choices) {
    return require("./compare")(state, choices, this.predictor);
  }
  async analyze({ state }) {
    const { forecastBatch } = require("../../evaluation/combat-prediction");
    const prediction = await forecastBatch([state], this.predictor);
    const forecast = prediction.rows?.[0];
    const checkpoint =
      state.scene === "rest"
        ? {
            afterHp: require("../rest/options")(state).find(
              (c) => c.kind === "rest",
            )?.afterHp,
          }
        : null;
    const graph = require("./graph")(state, state.combatPower, {
      forecast,
      checkpoint,
    });
    if (graph) return { ...graph, predictionFallback: prediction.reason };
    const nodes = state.map?.availableNodes || state.data.availableNodes || [];
    return {
      routes: nodes.map((node, index) => ({
        index,
        type: node.type,
        coord: node.coord,
        shop: /shop|merchant|商店/i.test(node.type),
        elite: /elite|精英/i.test(node.type),
        actionId:
          state.agent === "Map"
            ? state.actions.find((a) => a.cmd.index === index)?.id
            : null,
      })),
    };
  }
  score(action, state, strategy) {
    if (/rest|休息/i.test(action.label)) return strategy.safe ? 90 : 20;
    if (/elite|精英/i.test(action.label)) return strategy.safe ? 0 : 35;
    return 50;
  }
};
