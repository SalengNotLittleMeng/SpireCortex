const BaseAgent = require("../base.agent");
const {
  library,
  rules,
  lookup,
  bindings,
  match,
  clean,
} = require("../../knowledge/events");
const isAmount = (n) => Number.isFinite(n) && n >= 0;
// A changed or unknown option keeps the actual text. Only explicit immediate amounts are inferred.
function fallback(text) {
  const result = { gains: [], costs: [], effects: [{ resource: "UNKNOWN" }] };
  for (const m of text.matchAll(
    /(失去|支付|受到|回复|获得)\s*(\d+)\s*点?\s*(最大生命值?|生命值?|伤害|金币)/g,
  )) {
    const resource = m[3].startsWith("最大")
      ? "MAX_HP"
      : m[3] === "金币"
        ? "GOLD"
        : m[3] === "伤害"
          ? "DAMAGE"
          : m[1] === "回复"
            ? "HEAL"
            : "HP";
    result[/失去|支付|受到/.test(m[1]) ? "costs" : "gains"].push({
      resource,
      amount: Number(m[2]),
    });
  }
  return result;
}
function resolve(state, opt, key) {
  const template = library.templates[key];
  if (!template)
    return fallback(opt.description || opt.label || opt.title || "");
  const bound = bindings(key, opt);
  if (
    opt.description &&
    template.description &&
    !bound.description &&
    !template.description.includes(":") &&
    !template.description.includes("}{")
  )
    return fallback(opt.description);
  const vars = {
    ...state.data.variables,
    ...bound.title,
    ...bound.description,
  };
  const row = rules[key];
  const result = {};
  for (const side of ["gains", "costs", "effects"]) {
    result[side] = row[side].map(
      ({ resource, amount, target, trigger, interval }) => {
        const variable = amount?.variable;
        const value = variable ? vars[variable] : amount;
        const item = {
          resource,
          amount: isAmount(value) || value === "ALL" ? value : null,
        };
        if (trigger) item.trigger = trigger;
        if (interval) item.interval = vars[interval] ?? null;
        if (variable) item.variable = variable;
        if (target) {
          if (resource === "DELAYED_RELIC" || resource === "TEMPORARY_RELIC")
            item.combats = vars[target] ?? null;
          else if (
            resource === "CHOOSE_CARD" &&
            target === "FromCardChoiceCount"
          )
            item.poolSize = vars[target] ?? null;
          else
            item.target = Object.hasOwn(vars, target) ? vars[target] : target;
        }
        return item;
      },
    );
  }
  if (template.relicId) result.relicId = template.relicId;
  return result;
}
// This is a visible-resource estimate, not a preview of hidden rewards or combat.
function project(p, option) {
  let { hp, maxHp, gold } = p;
  const warnings = [];
  for (const [side, sign] of [
    ["costs", -1],
    ["gains", 1],
  ]) {
    for (const { resource, amount, trigger } of option[side]) {
      if (trigger) continue;
      if (amount === null) {
        warnings.push(resource + " 数值未知");
        if (resource === "GOLD") gold = null;
        if (["HEAL", "HP", "DAMAGE", "MAX_HP"].includes(resource)) hp = NaN;
        continue;
      }
      if (resource === "GOLD" && Number.isFinite(gold))
        gold = amount === "ALL" ? 0 : gold + sign * amount;
      if (resource === "MAX_HP" && Number.isFinite(maxHp)) {
        maxHp += sign * amount;
        hp = Math.min(hp, maxHp);
        warnings.push("上限变化后的实际回血待确认");
      }
      if (resource === "HP" || resource === "DAMAGE") hp += sign * amount;
      if (resource === "DAMAGE") warnings.push("按未减免伤害估计");
      if (resource === "HEAL")
        hp = amount === "ALL" ? maxHp : Math.min(maxHp, hp + amount);
    }
  }
  if (Number.isFinite(hp) && hp <= 0) warnings.push("可能致死");
  if (gold < 0) warnings.push("金币不足");
  if (option.effects.some((x) => x.resource === "COMBAT"))
    warnings.push("需要战斗，奖励有条件，损血未计");
  if (option.effects.some((x) => ["DYNAMIC", "UNKNOWN"].includes(x.resource)))
    warnings.push("效果未完全解析，以现场文本为准");
  return { hp: Number.isFinite(hp) ? hp : null, maxHp, gold, warnings };
}
module.exports = class EventAgent extends BaseAgent {
  analyze({ state }) {
    if (state.agent !== "Event") return { options: [] };
    const data = state.data || {};
    const event =
      lookup(state.eventId) ||
      lookup(data.title) ||
      lookup(data.pageKey?.split(".")[0]);
    const options = state.actions.map(({ id, cmd, label }) => {
      const opt = data.options?.find(
        (x, i) => (x.index ?? i) === cmd?.optionIndex,
      );
      if (!opt)
        return {
          id,
          label,
          gains: [],
          costs: [],
          effects: [{ resource: "PROCEED" }],
        };
      const key = match(event, data, opt);
      const result = resolve(state, opt, key);
      // Preserve implicit curses even if their localized name is only available at runtime.
      const curse = result.effects.find(
        (e) =>
          e.resource === "ADD_CARD" &&
          require("../../../data/knowledge/cards.json").some(
            (c) => c.pool === "curse" && c.name === e.target,
          ),
      );
      if (curse) {
        result.effects = result.effects.filter((e) => e !== curse);
        result.costs.push({ ...curse, resource: "CURSE" });
      }
      const has = (r) =>
        result.gains.some((x) => !x.trigger && x.resource === r);
      return {
        id,
        key,
        label: opt.label || opt.title || label,
        description: clean(
          opt.description || library.templates[key]?.description,
        ),
        ...result,
        ...require("../../knowledge/enchantments").hints([
          opt.description || library.templates[key]?.description,
        ]),
        projection: project(state.player, result),
        gold: has("GOLD"),
        potion: has("POTION"),
        cardReward: has("CARD_REWARD") || has("CHOOSE_CARD"),
      };
    });
    return {
      eventId: event?.id || state.eventId,
      title: data.title || event?.name,
      pageKey: data.pageKey,
      version: library.version,
      versionVerified: state.gameVersion === library.version,
      options,
    };
  }
  score(action, state) {
    const option = this.analyze({ state }).options.find(
      (x) => x.id === action.id,
    );
    if (option?.projection?.hp != null && option.projection.hp <= 0)
      return -1000;
    return option?.costs.length || /失去|lose/i.test(action.label) ? 10 : 50;
  }
};
