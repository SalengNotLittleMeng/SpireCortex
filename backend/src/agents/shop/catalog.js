// Action IDs are scoped to one snapshot. Never reuse an index after a purchase.
const { toolsFor } = require("../../knowledge/service");
function catalog(state) {
  const knowledge = toolsFor(state);
  const slots = knowledge.get_player_potions({}).slots;
  const relics = new Set((state.player.relics || []).map((r) => r?.id || r));
  const items = (state.data.items || []).map((item, i) => {
    const index = item.index ?? i;
    const action = state.actions.find(
      (a) => a.cmd.type === "shop_buy" && a.cmd.itemIndex === index,
    );
    const { type, id, name } = item;
    const ref = ["card", "relic", "potion"].includes(type)
      ? knowledge["get_" + type]({ [type + "Id"]: id || name }).items?.[0]
      : null;
    return {
      actionId: action?.id,
      index,
      type,
      id: id || ref?.id,
      name,
      upgradeLevel: item.upgradeLevel,
      cost: item.cost ?? item.price,
      description: item.description || ref?.description,
      note: ref?.note,
      available:
        !!action &&
        item.affordable !== false &&
        item.enabled !== false &&
        (type !== "card_removal" ||
          !!state.player.deck?.some(require("../deck/removal-guard").allowed)),
    };
  });
  return {
    items,
    gold: state.player.gold ?? state.data.gold,
    freeSlots: slots?.free ?? null,
    blocked: relics.has("SOZU"),
    refresh: relics.has("THE_COURIER"),
  };
}
function validatePlan(shop, ids, request = {}) {
  const fail = (error) => ({ error });
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length)
    return fail("缺少商品或重复使用同一动作");
  const selected = ids.map((id) => shop.items.find((c) => c.actionId === id));
  if (
    selected.some(
      (c) => !c?.available || !Number.isInteger(c.cost) || c.cost < 0,
    )
  )
    return fail("商品不存在、不可买或价格未知");
  if (
    request.required?.some((id) => !ids.includes(id)) ||
    request.excluded?.some((id) => ids.includes(id))
  )
    return fail("未满足必选或排除条件");
  const total = selected.reduce((sum, c) => sum + c.cost, 0);
  if (
    !Number.isInteger(shop.gold) ||
    total > shop.gold ||
    total > (request.maxCost ?? Infinity) ||
    shop.gold - total < (request.reserve ?? 0)
  )
    return fail("金币或预留预算不足");
  let potions = 0,
    blocked = shop.blocked;
  for (const item of selected) {
    if (item.id === "SOZU") blocked = true;
    if (item.type === "potion") {
      if (blocked) return fail("添水阻止获得药水");
      if (shop.freeSlots == null) return fail("药水槽容量未知，需刷新模组");
      if (++potions > shop.freeSlots) return fail("空药水槽不足");
    }
  }
  if (request.requirePotion && !potions) return fail("缺少指定的药水补偿");
  const refresh =
    shop.refresh ||
    selected.some((c) =>
      [
        "MEMBERSHIP_CARD",
        "THE_COURIER",
        "POTION_BELT",
        "PHIAL_HOLSTER",
        "CAULDRON",
        "ALCHEMICAL_COFFER",
      ].includes(c.id),
    );
  return { ids, total, remaining: shop.gold - total, refresh };
}
function checkDecision(shop, decision) {
  const ids = decision.purchaseIds ?? [decision.actionId];
  if (!Array.isArray(ids) || ids[0] !== decision.actionId)
    return { error: "首笔购买与购物计划不符" };
  return validatePlan(shop, ids, shop.activeRequest);
}
module.exports = { catalog, validatePlan, checkDecision };
