const BaseAgent = require("../base.agent");
module.exports = class DeckAgent extends BaseAgent {
  // 未来接入训练模型时只替换这个接口。无有效估计时由楼层先验接管。
  powerProfile(state) {
    return (
      state.combatPower ?? { source: "baseline", overall: 1, confidence: 0 }
    );
  }
  rewardReview = new (require("./reward-review"))();
  assessment = new (require("./assessment").Assessment)();
  analyze({ state }) {
    return require("./assessment").analyze(state);
  }
  score(action, state, strategy) {
    if (action.cmd.type === "skip") return 10;
    return 40;
  }
};
