const BaseAgent = require("../base.agent");
module.exports = class ShopAgent extends BaseAgent {
  static consult(state, memory, reports, provider) {
    return require("./consultation")(state, memory, reports, provider);
  }
  score(action, state, strategy) {
    if (action.cmd.type === "shop_open") return 99;
    if (action.cmd.type !== "shop_buy") return 30;
    const item = state.data.items?.find(
      (c, i) => (c.index ?? i) === action.cmd.itemIndex,
    );
    // Do not spend gold solely because the strategy or provider failed.
    if (
      !item ||
      item.affordable === false ||
      !Number.isFinite(item.cost ?? item.price)
    )
      return 0;
    return state.player.gold - (item.cost ?? item.price) >= strategy.reserve
      ? 20
      : 0;
  }
};
