// Keep the operation outside compact(data): the deck often exceeds the excerpt limit.
module.exports = function operation({ scene, data, actions }, source) {
  if (scene !== "card_selection") return;
  const mode =
    data.promptKey ||
    (/Enchant/.test(data.screen)
      ? "TO_ENCHANT"
      : /Transform/.test(data.screen)
        ? "TO_TRANSFORM"
        : null);
  if (!mode && data.isCardReward) return;
  const instruction =
    {
      TO_ENCHANT: "给已有牌附魔，按触发频率和附魔收益选择载体，原牌保留",
      TO_TRANSFORM:
        "变化已有牌，原牌被替换，新牌未知。优先牺牲边际价值低的牌，保护关键牌",
      TO_UPGRADE: "升级已有牌，比较升级前后的增量",
      TO_REMOVE: "移除已有牌，仅考虑合法目标",
    }[mode] || "特殊选牌，依据界面任务判断，不假定获得新牌";
  const cards = (data.cards || []).map((c, i) => ({
    actionId: actions.find(
      (a) =>
        a.cmd?.type === "select_card" && a.cmd.cardIndex === (c.index ?? i),
    )?.id,
    name: c.name,
    type: c.type,
    cost: c.cost,
    enchantment: c.enchantmentId,
    description: c.description,
  }));
  const types = new Set(cards.map((c) => c.type));
  const options = source?.options
    ?.filter((o) => {
      if (o.locked) return false;
      const text = o.description || "";
      if (mode === "TO_TRANSFORM") return /变化|变形|转换/.test(text);
      if (mode !== "TO_ENCHANT" || !text.includes("附魔")) return false;
      return Object.entries({
        攻击牌: "Attack",
        技能牌: "Skill",
        能力牌: "Power",
      }).every(([word, type]) => !text.includes(word) || types.has(type));
    })
    .map((o) => o.description);
  return {
    mode,
    instruction,
    min: data.minSelect,
    max: data.maxSelect,
    canSkip: data.canSkip,
    source: source?.title,
    possibleEffects: options,
    ...(mode === "TO_ENCHANT"
      ? require("../knowledge/enchantments").hints(options)
      : {}),
    cards,
  };
};
