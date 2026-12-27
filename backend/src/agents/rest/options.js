const config = require("../../evaluation/parameters");
module.exports = function options(state) {
  const owned = require("./relics").inventory(state);
  const { relics: values } = require("../../evaluation/parameters/rest.json");
  const { hp, maxHp } = state.player;
  return state.actions
    .filter((a) => a.cmd.type === "rest_option")
    .map((a) => {
      const opt = state.data.options?.find((o) => o.id === a.cmd.option);
      const id = String(a.cmd.option).toLowerCase();
      const kind =
        opt?.kind ||
        { heal: "rest", rest: "rest", smith: "smith", upgrade: "smith" }[id] ||
        "special";
      const row = {
        kind,
        option: id.toUpperCase(),
        actionId: a.id,
        name: opt?.name || a.label || a.cmd.option,
        description: opt?.description,
      };
      if (kind === "rest" && maxHp > 0 && Number.isFinite(hp)) {
        // GetHealAmount includes relic modifiers. Only add the pillow for legacy snapshots.
        const pillow = owned.has("REGAL_PILLOW");
        const known = Number.isFinite(opt?.healAmount);
        const amount = known
          ? Math.floor(opt.healAmount)
          : Math.floor(maxHp * config.healFraction) +
            (pillow ? values.pillowHeal : 0);
        row.note = pillow
          ? " · 皇家枕头已计入" +
            (known ? "游戏回血量" : " +" + values.pillowHeal)
          : "";
        if (owned.has("STONE_HUMIDIFIER")) {
          row.maxHpGain = values.humidifierMaxHp;
          row.note += " · 石炉加湿器，最大生命 +" + row.maxHpGain;
        }
        row.estimated = !known;
        row.heal = Math.max(0, Math.min(maxHp - hp, amount));
        row.afterHp = hp + row.heal;
      }
      return row;
    });
};
