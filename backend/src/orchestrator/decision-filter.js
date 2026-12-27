// Overlay takes precedence: a post-combat reward still has a combat room.
module.exports = function skip(state) {
  const { scene, actions, data, room } = state;
  if (
    scene === "combat" ||
    scene === "hand_select" ||
    state.agent === "Combat" ||
    (room === "combat" &&
      scene === "card_selection" &&
      !data.isCardReward &&
      !data.promptKey &&
      !data.screen?.startsWith("NDeck"))
  )
    return "战斗中，仅观察";
  // Leave genuinely optional rewards for the next observation after collecting gold.
  if (
    scene === "rewards" &&
    actions.some(
      ({ cmd }) =>
        cmd.type === "select_reward" &&
        data.rewards?.find((r, i) => (r.index ?? i) === cmd.rewardIndex)
          ?.type === "gold",
    )
  )
    return "等待领取金币";
  if (
    scene === "map" &&
    actions.length === 1 &&
    actions[0].cmd?.type === "select_map_node"
  )
    return "唯一可达节点 · " + actions[0].label;
  if (!state.agent || actions.length < 2) return "无需选择";
  if (
    scene === "rewards" &&
    actions.every(
      ({ cmd }) =>
        cmd.type === "proceed" ||
        (cmd.type === "select_reward" &&
          ["card", "gold"].includes(
            data.rewards?.find((r, i) => (r.index ?? i) === cmd.rewardIndex)
              ?.type,
          )),
    )
  )
    return "直接领取或打开选牌";
  return null;
};
