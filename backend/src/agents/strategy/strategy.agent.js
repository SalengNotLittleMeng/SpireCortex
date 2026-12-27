const RunMemory = require("../../memory/run-memory");

module.exports = class StrategyAgent extends RunMemory {
  observe(state, policy = "rule") {
    const memory = super.observe(state);
    return policy === "llm" ? memory : this.rules(state, memory);
  }
  rules(state, memory) {
    return require("./rule-context")(state, memory);
  }
  plan(input, policy) {
    if (policy.name === "llm") return policy.plan(input);
    const best = input.scenarios[0];
    const goal = best.reasons[0] || input.strategy.goal;
    return {
      id: best.scenarioId,
      goal,
      reason: best.reasons.join("；") || goal,
    };
  }
};
