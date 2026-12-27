const { describe, miss } = require("./metrics");
const rules = require("../parameters/card-conditions.json");
const round = (x) => Number(x.toFixed(5));
function roles(c) {
  const keys = Object.keys(c.effects);
  if (c.generated || c.id === "BLADE_DANCE") keys.push("damage");
  if (c.type === "Power") keys.push("power");
  for (const r of rules) {
    if (r.sources.includes(c.id)) keys.push(r.name + "来源");
    if (r.requires.includes(c.id)) keys.push(r.name + "收益");
  }
  return [...new Set(keys)];
}
module.exports = function construction(player, data) {
  const deck = player.deck.map(describe);
  const drawProfile = require("./draw").profile(player);
  const { evidence } = require("./impact");
  // Peer measurements use the same upgrade and generated-card rules as the candidate.
  const marginal = require("./marginal")(
    player.deck.map((c) => evidence(c, [])),
    drawProfile.opening,
  );
  const relics = (player.relics || []).map((r) =>
    typeof r === "string" ? r : r?.id,
  );
  function snapshot(cards, draw = drawProfile.opening) {
    const n = cards.length;
    const counts = {};
    for (const c of cards)
      for (const k of roles(c)) counts[k] = (counts[k] || 0) + 1;
    const density = Object.fromEntries(
      Object.entries(counts).map(([k, v]) => [k, round(v / n)]),
    );
    const startup = {};
    for (const { name, sources, requires } of rules) {
      const source = relics.some((id) => sources.includes(id)),
        payoff = relics.some((id) => requires.includes(id));
      const a = counts[name + "来源"] || 0,
        b = counts[name + "收益"] || 0;
      const either = cards.filter(
        (c) => sources.includes(c.id) || requires.includes(c.id),
      ).length;
      const noSource = source ? 0 : miss(n, a, draw),
        noPayoff = payoff ? 0 : miss(n, b, draw);
      startup[name] = {
        sourceReady: round(1 - noSource),
        pairReady: round(
          1 -
            noSource -
            noPayoff +
            (source || payoff ? 0 : miss(n, either, draw)),
        ),
      };
    }
    return { size: n, counts, density, startup };
  }
  const skip = { ...snapshot(deck), hand: marginal.baseline };
  const elite =
    drawProfile.eliteOpening !== drawProfile.opening
      ? require("./marginal")(
          player.deck.map((c) => evidence(c, [])),
          drawProfile.eliteOpening,
        )
      : null;
  if (elite)
    skip.elite = {
      hand: elite.baseline,
      startup: snapshot(deck, drawProfile.eliteOpening).startup,
    };
  const rows = data.rows
    .filter((r) => !r.skip)
    .map(({ actionId, cards: [card], delta, after }) => {
      const next = snapshot([...deck, card]);
      const densityDelta = Object.fromEntries(
        Object.entries(next.density).map(([k, v]) => [
          k,
          round(v - (skip.density[k] || 0)),
        ]),
      );
      const known = Number.isInteger(card.cost) && card.cost >= 0;
      return {
        actionId,
        ...marginal.evaluate(card),
        ...(elite
          ? {
              elite: {
                entryCost: elite.evaluate(card).entryCost,
                startupAfter: snapshot(
                  [...deck, card],
                  drawProfile.eliteOpening,
                ).startup,
              },
            }
          : {}),
        densityAfter: next.density,
        densityDelta,
        startupAfter: next.startup,
        overlap: roles(card).filter((k) => skip.counts[k]),
        newRoles: roles(card).filter((k) => !skip.counts[k]),
        energy: known
          ? {
              averageDelta:
                delta.averageCost ?? (data.base.averageCost == null ? null : 0),
              multipleHighCostAfter: after.multipleHighCost,
            }
          : null,
        ceilingEvidence: Object.keys(next.startup).filter(
          (k) => next.startup[k].pairReady > skip.startup[k].pairReady,
        ),
      };
    });
  return {
    drawProfile,
    method:
      "跳过为基准。relativeQuality按可识别效果分项比较，/energy为每费，/free为零费单卡；all含基础牌，built排除未升级未附魔打防、诅咒与状态，n为样本数，null为无参照。entryCost对照skip.hand，change为加入后减基准。oneCopy为抽到某一原有实例概率；over3/4为手牌固定总费超过3/4的概率，未知费用按零计，仅作争费线索，不代表卡手。setupEnergy为新增能力牌固定费用。仅统计可识别功能及机制，密度按张数/牌组大小。按普通战opening均匀抽取，eliteOpening为精英起手，turns为前四回合空手时固定抽数，周期计数缺失从零估算，sourceReady为见来源、pairReady为来源与收益齐备概率，相关遗物视为已持有，不计触发顺序、固有、回合内过牌与药水。overlap仅为功能交集，ceilingEvidence仅指配合更易凑齐。",
    skip,
    rows,
  };
};
