const { validatePlan, catalog } = require("./catalog");
const guard = require("../deck/removal-guard");
// Only actual specialist proposals survive. Recheck against the latest constraints and inventory.
module.exports = function recover(state, reports) {
  const data = reports.Shop?.data;
  if (!data || state.scene !== "shop") return null;
  const shop = catalog(state);
  for (const turn of [...data.rounds].reverse()) {
    for (const plan of turn.plans || []) {
      if (!plan.specialist || guard.unsafe(state, plan)) continue;
      const result = validatePlan(shop, plan.ids, data.activeRequest);
      if (
        result.error ||
        plan.ids.some((id) =>
          data.items?.some((i) => i.actionId === id && !i.available),
        )
      )
        continue;
      const items = plan.ids.map((id) =>
        shop.items.find((i) => i.actionId === id),
      );
      if (
        items.some((i) => i.type === "card_removal") &&
        !reports.Deck?.data?.removal?.recommended
      )
        continue;
      const pick = state.actions.find((a) => a.id === plan.ids[0]);
      if (!pick) continue;
      data.advisoryOnly = true;
      data.selected = result;
      return {
        pick,
        ranked: state.actions,
        policy: "rule",
        advisoryOnly: true,
        reason:
          "战略未完成，仅供参考。商店候选 · " +
          items.map((i) => i.name).join(" + ") +
          "，共 " +
          result.total +
          " 金币。" +
          plan.benefit +
          " 风险：" +
          plan.risk,
        planning: {
          goal: "商店候选待确认",
          reports,
          selected: { actionId: pick.id },
          tentative: true,
          engine: "ShopFallback",
        },
      };
    }
  }
  return null;
};
