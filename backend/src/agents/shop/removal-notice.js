module.exports = function notice(state, decision) {
  if (state.scene !== "shop" || !decision) return;
  const reports = decision.planning?.reports;
  const planned = reports?.Shop?.data?.selected?.ids || [decision.pick.id];
  const index = planned.findIndex((id) => {
    const cmd = state.actions.find((a) => a.id === id)?.cmd;
    return (
      cmd?.type === "shop_buy" &&
      state.data.items?.find((v, i) => (v.index ?? i) === cmd.itemIndex)
        ?.type === "card_removal"
    );
  });
  const target = reports?.Deck?.data?.removal?.recommended;
  const text =
    index < 0
      ? "本轮不删牌"
      : (index === 0 ? "现在删牌" : "第" + (index + 1) + "笔删牌") +
        " · " +
        (target?.name || "进入删牌界面确认目标");
  decision.removalNotice = (decision.advisoryOnly ? "候选方案 · " : "") + text;
  decision.reason = decision.removalNotice + "。" + decision.reason;
};
