const { z } = require("zod");
const { evaluator } = require("./impact");
const rewards = require("../../agents/deck/candidates");
const { toolsFor } = require("../../knowledge/service");
const ids = z.array(z.string().trim().min(1).max(100)).min(1).max(5);
const args = z.union([
  z.strictObject({ actionIds: ids }),
  z.strictObject({ cardIds: ids }),
]);

// Merchant cost is gold. It must never be passed to metrics as the card's energy cost.
function options(state) {
  if (!state.data || !Array.isArray(state.actions)) return [];
  if (state.scene === "card_selection")
    return rewards(state).map(({ actionId, card, label }) => ({
      actionId,
      label,
      card,
    }));
  if (state.scene === "shop")
    return state.actions.flatMap(({ id, cmd }) => {
      if (cmd?.type !== "shop_buy") return [];
      const item = state.data.items?.find(
        (x, i) => (x.index ?? i) === cmd.itemIndex,
      );
      if (
        item?.type !== "card" ||
        item.affordable === false ||
        item.enabled === false
      )
        return [];
      const { cost, price, energyCost, ...card } = item;
      return [
        {
          actionId: id,
          label: item.name,
          gold: cost ?? price,
          card: { ...card, type: item.cardType, cost: energyCost },
        },
      ];
    });
  if (state.scene === "event")
    return state.actions.flatMap(({ id, cmd }) => {
      if (cmd?.type !== "select_event_option") return [];
      const option = state.data.options?.find(
        (x, i) => (x.index ?? i) === cmd.optionIndex,
      );
      if (!option?.grantedCard?.id || option.locked) return [];
      return [{ actionId: id, label: option.label, card: option.grantedCard }];
    });
  return [];
}

function resolve(state, card) {
  if (!card || card.id || !card.name) return card;
  const found = toolsFor(state).get_card({
    cardId: card.name.replace(/\+\d*$/, ""),
  }).items?.[0];
  return found?.id
    ? {
        ...card,
        id: found.id,
        upgradeLevel: card.upgradeLevel ?? (/\+\d*$/.test(card.name) ? 1 : 0),
      }
    : card;
}
function compare(state) {
  const choices = options(state);
  if (!choices.length) return null;
  const engine = evaluator(state.player);
  if (!engine) return { unavailable: "缺少当前卡组" };
  const rows = choices.map(({ actionId, label, gold, card }) => ({
    actionId,
    label,
    gold,
    skip: !card,
    ...engine.add(card ? [resolve(state, card)] : []),
  }));
  const data = { base: engine.base, rows };
  if (state.scene === "card_selection" && state.data.isCardReward)
    data.construction = require("./construction")(state.player, data);
  return data;
}
// Compact snapshot for LLMs. Full before/after evidence stays in the console.
function summary(data) {
  if (!data?.rows) return data;
  return {
    base: data.base,
    ...(data.reviewWarning ? { reviewWarning: data.reviewWarning } : {}),
    rows: data.rows.map(({ after, ...row }) => {
      for (const field of ["review", "scenario"])
        if (row[field]?.construction) {
          const { construction, ...rest } = row[field];
          row[field] = rest;
        }
      return row;
    }),
  };
}
function evaluate(state, input) {
  const request = args.safeParse(input);
  if (!request.success) return { error: "指定 actionIds 或 cardIds，最多五张" };
  const engine = evaluator(state.player);
  if (!engine) return { unavailable: "缺少当前卡组" };
  const { cardIds, actionIds } = request.data;
  let cards;
  if (cardIds) {
    const library = toolsFor(state).get_cards({ ids: cardIds }).items;
    if (!library || library.some((x) => !x.id))
      return { error: "卡牌未收录或名称不唯一" };
    cards = library.map((c) => ({ id: c.id }));
  } else {
    if (
      new Set(actionIds).size !== actionIds.length ||
      (actionIds.length > 1 && state.scene !== "shop")
    )
      return { error: "不能重复或合并互斥动作" };
    const choices = options(state);
    const selected = actionIds.map((id) =>
      choices.find((c) => c.actionId === id),
    );
    if (selected.some((c) => !c?.card))
      return { error: "动作不是可评估的加牌选项" };
    cards = selected.map((c) => resolve(state, c.card));
  }
  return { hypothetical: true, base: engine.base, ...engine.add(cards) };
}
module.exports = { compare, evaluate, summary };
