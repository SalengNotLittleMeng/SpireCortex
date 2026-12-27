// 删牌、升级、变形和多选也使用 card_selection，不能推断为加牌。
module.exports = function candidates(state) {
  const { data, player, actions } = state;
  if (
    state.scene !== "card_selection" ||
    data.isCardReward !== true ||
    data.maxSelect > 1 ||
    !Array.isArray(player.deck)
  )
    return [];
  const choices = [];
  for (const { id, cmd, label } of actions) {
    if (!cmd) return [];
    const skip = cmd.type === "skip";
    if (!skip && cmd.type !== "select_card") return [];
    const card = data.cards?.find((c, i) => (c.index ?? i) === cmd.cardIndex);
    if (!skip && !card) return [];
    const deck = skip ? player.deck : [...player.deck, card];
    choices.push({
      card: skip ? null : card,
      actionId: id,
      label: skip ? "跳过" : label,
      state: { ...state, player: { ...player, deck } },
    });
  }
  return choices;
};
