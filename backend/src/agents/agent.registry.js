module.exports = class AgentRegistry {
  constructor(agents, policies, planner) {
    this.planner = planner;
    this.agents = agents;
    this.policies = policies;
  }
  decide(state, context, selected) {
    const agent = this.agents[state.agent];
    if (!agent || !state.actions.length) return null;
    const open =
      state.scene === "shop" &&
      state.actions.find((a) => a.cmd.type === "shop_open");
    if (open)
      return {
        pick: open,
        ranked: [open],
        reason: "先查看商店商品与实际价格",
        policy: "rule",
        ms: 0,
      };
    const removal = require("./deck/removal");
    if (removal.isRemoval(state)) {
      const target = removal.plan(state, context?.tracking).recommended;
      const pick = state.actions.find((a) => a.id === target?.actionId);
      if (!pick) return null;
      return {
        pick,
        ranked: [pick],
        reason: target.reason,
        policy: "rule",
        ms: 0,
      };
    }
    const policy = this.policies.resolve(state.agent, selected);
    if (
      ["Event", "Map", "Shop", "Reward", "Rest", "Deck"].includes(
        state.agent,
      ) &&
      ["llm", "rule"].includes(policy.name)
    )
      return this.planner.decide(agent, state, context, policy);
    return require("../tracing/trace.service").span(
      "Combat",
      { policy: policy.name },
      () => agent.decide(state, context, policy),
    );
  }
};
