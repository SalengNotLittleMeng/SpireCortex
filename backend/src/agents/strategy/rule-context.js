const config = require("../../evaluation/parameters/strategy");
module.exports = function rules(state, memory) {
  const safe =
    state.player.hp / state.player.maxHp < config.lowHp ||
    memory.report?.loss >= config.largeLoss;
  return {
    ...memory,
    safe,
    reserve: safe ? 25 : 70,
    goal: safe
      ? "优先保血，寻找休息点"
      : memory.previousAdvice?.goal || "保持输出，补充过牌",
  };
};
