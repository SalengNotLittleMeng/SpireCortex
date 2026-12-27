const BaseAgent = require("../base.agent");
module.exports = class RewardAgent extends BaseAgent {
  score(action, state, strategy) {
    return action.cmd.type === "proceed" ? 0 : 60;
  }
};
