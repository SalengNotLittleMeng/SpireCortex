/** 注册策略后，可在 settings.policies 中按 Agent 指定默认实现。 */
module.exports = class PolicyRegistry {
  policies = new Map();
  register(policy) {
    this.policies.set(policy.name, policy);
  }
  resolve(agent, selected) {
    const name =
      require("../../../configs/settings").policies[agent] || selected;
    if (name === "llm" && !require("../providers/model-gate").enabled)
      return this.policies.get("rule");
    const policy = this.policies.get(name);
    if (!policy) throw Error("未注册策略 " + name);
    return policy;
  }
};
