const { relics: values } = require("../../evaluation/parameters/rest.json");
const sources = {
  COOK: "MEAT_CLEAVER",
  LIFT: "GIRYA",
  DIG: "SHOVEL",
  KINDLE: "PUMPKIN_CANDLE",
};
function inventory(state) {
  return new Map(
    (state.player.relics || [])
      .filter(Boolean)
      .map((r) => [typeof r === "string" ? r : r.id, r]),
  );
}

// A relic alone never creates an action. The game must also offer the option.
function evaluate(state, choices, deck) {
  const owned = inventory(state);
  const tent = owned.has("MINIATURE_TENT");

  for (const c of choices) {
    const relic = sources[c.option];
    if (!relic || !owned.has(relic)) continue;
    c.relic = relic;
    const counter = owned.get(relic).counter;
    if (c.option === "COOK") {
      const targets =
        deck?.removal?.targets ||
        require("../deck/removal").plan(state).targets;
      c.targets = targets;
      c.maxHpGain = values.cookMaxHp;
      c.ready =
        targets.length === values.cookCards &&
        new Set(targets.map((t) => t.instanceId).filter(Boolean)).size ===
          values.cookCards;
      c.benefit =
        "移除 " +
        values.cookCards +
        " 张牌，最大生命 +" +
        c.maxHpGain +
        "。" +
        (c.ready
          ? "建议移除 " + targets.map((t) => t.name).join("、")
          : "缺少两个明确的删牌目标，需复核");
    } else if (c.option === "LIFT") {
      c.remaining = Number.isInteger(counter)
        ? Math.max(0, values.liftLimit - counter)
        : null;
      c.ready = c.remaining !== 0;
      c.benefit =
        "力量 +1" +
        (c.remaining == null ? "" : "，剩余 " + c.remaining + " 次") +
        "。攻击牌 " +
        (deck?.attacks ?? "未知") +
        " 张，多段或高频攻击受益更大";
    } else if (c.option === "DIG") {
      c.ready = true;
      c.benefit = "挖掘随机遗物，收益不确定，缺少关键升级时优先考虑";
    } else if (c.option === "KINDLE") {
      c.ready = true;
      c.charges = counter;
      c.benefit =
        "恢复南瓜蜡烛的额外能量" +
        (Number.isInteger(counter) ? "，当前剩余 " + counter + " 场" : "");
    }
  }
  return tent;
}

// The rule path uses a shortlist. Strategy can trade these benefits against a specific upgrade.
function decide({ choices, heal, smith, urgent, deck, upgrades, tent }) {
  const find = (id) => choices.find((c) => c.ready && c.option === id);
  const cook = find("COOK"),
    lift = find("LIFT"),
    dig = find("DIG"),
    kindle = find("KINDLE");
  const keyUpgrade =
    upgrades[0]?.rationale ||
    upgrades[0]?.benefits?.some((b) =>
      ["启动", "稳定性", "上限", "机制"].includes(b),
    );
  const attackHeavy = deck?.attacks >= 3 && deck.attacks * 3 >= deck.size;
  const priority = [
    tent && cook,
    urgent && heal?.heal !== 0 && heal,
    cook?.targets.some((t) => t.priority < 2) && cook,
    kindle?.charges === 0 && kindle,
    keyUpgrade && smith,
    cook,
    attackHeavy && lift,
    heal?.maxHpGain && heal.heal > 0 && heal,
    dig,
    deck?.attacks > 0 && lift,
    kindle?.charges <= 1 && kindle,
    smith,
    heal?.heal > 0 && heal,
    lift,
    kindle,
    heal,
    ...choices.filter((c) => c.ready !== false),
    ...choices,
  ];
  // Rebuild from the latest enabled inputs after each action, never replay old action IDs.
  const sequence = [...new Set(priority.filter(Boolean))];
  const chosen = sequence[0]?.ready === false ? null : sequence[0];
  const reason =
    chosen?.kind === "rest"
      ? "恢复 " +
        (heal.heal ?? "未知") +
        " 点生命" +
        (heal.estimated ? "（估算）" : "") +
        (heal.note || "")
      : chosen?.kind === "smith"
        ? "升级 " +
          (upgrades[0]?.name || "可升级卡牌") +
          (upgrades[0]
            ? " · " + (upgrades[0].rationale || upgrades[0].reason)
            : "")
        : chosen?.benefit || sequence[0]?.benefit || "特殊操作，请复核效果";
  return {
    actionId: chosen?.actionId,
    sequence: tent ? sequence.map((c) => c.actionId) : undefined,
    reason:
      (tent && sequence.length
        ? "微型帐篷，依次考虑 " + sequence.map((c) => c.name).join(" → ") + "。"
        : "") + reason,
  };
}
module.exports = { inventory, evaluate, decide };
