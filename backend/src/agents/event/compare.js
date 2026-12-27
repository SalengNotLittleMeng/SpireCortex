const { z } = require("zod");
const schema = z.strictObject({
  actionIds: z.array(z.string()).min(1).max(3),
  reserveHp: z.number().int().nonnegative().optional(),
  reserveGold: z.number().int().nonnegative().optional(),
  routes: z.boolean().default(false),
});
// A comparison is a read-only hypothetical. Future effects and unknown prices are not applied.
module.exports = async function compare(args, report, state, map, register) {
  const parsed = schema.safeParse(args);
  if (!parsed.success || !report)
    return { error: "指定当前事件的 1–3 个合法动作" };
  const { actionIds, reserveHp, reserveGold, routes } = parsed.data;
  const selected = actionIds.map((id) =>
    report.options.find((o) => o.id === id),
  );
  if (
    new Set(actionIds).size !== selected.length ||
    selected.some((o) => !o?.projection)
  )
    return { error: "动作重复或不可用" };
  const results = [];
  for (const o of selected) {
    const { hp, maxHp, gold, warnings } = o.projection;
    const row = { id: o.id, hp, maxHp, gold, warnings: [...warnings] };
    if (reserveHp != null && hp != null) row.hpMargin = hp - reserveHp;
    if (reserveGold != null && gold != null)
      row.goldMargin = gold - reserveGold;
    if (routes) {
      if (
        !state.actMap ||
        !(hp > 0 && Number.isFinite(gold) && gold >= 0 && maxHp > 0) ||
        o.effects.some((e) =>
          ["REPLACE_MAP", "UNKNOWN", "COMBAT", "DYNAMIC"].includes(e.resource),
        ) ||
        o.costs.concat(o.gains).some((e) => !e.trigger && e.amount === null)
      )
        row.warnings.push("无法可靠推演后续路线");
      else {
        const source = structuredClone(state);
        Object.assign(source.player, { hp, maxHp, gold });
        const forecast = await map.analyze({ state: source });
        const scoped = forecast.routes
          .slice(0, 3)
          .map((r) => ({ ...r, candidateId: o.id }));
        row.routes = register({ routes: scoped }).routes.map(
          ({ routeId, category, type, projection }) => ({
            routeId,
            category,
            type,
            risk: projection?.risk,
            nearRisk: projection?.nearRisk,
            finalHp: projection?.finalHp,
          }),
        );
        if (!row.routes.length) row.warnings.push("没有可见路线");
      }
    }
    results.push(row);
  }
  const result = {
    request: parsed.data,
    results,
    scope: "仅代入可见生命、上限与金币，未模拟遗物、卡组和后续事件效果",
  };
  (report.rounds ??= []).push(result);
  return result;
};
