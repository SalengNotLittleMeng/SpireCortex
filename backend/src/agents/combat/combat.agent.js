const BaseAgent = require("../base.agent");
module.exports = class CombatAgent extends BaseAgent {
  score(action, state, strategy) {
    if (action.cmd.type === "end_turn") return 0;
    if (action.cmd.type === "confirm_selection") return 100;
    if (/防御|Defend/i.test(action.label)) return strategy.safe ? 80 : 35;
    return 50;
  }
};
