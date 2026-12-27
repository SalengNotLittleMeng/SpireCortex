const data = require("../parameters/unknown.json");
const { growth } = require("../parameters");

// 展开为等概率索引，保留事件频率和事件内完整选项路径的条件频率。
const pools = data.acts.map(({ rooms, events }) => ({
  shop: rooms.shop / (rooms.shop + rooms.treasure + rooms.event),
  treasure: rooms.treasure / (rooms.shop + rooms.treasure + rooms.event),
  choices: Object.entries(events).flatMap(([key, e]) =>
    Array(e.n).fill({ ...e, combat: key.endsWith("#combat") }),
  ),
}));
const fallback = { shop: 0.06, treasure: 0.05, choices: [{ upgrade: 0.5 }] };
function unknownPool(act, version) {
  return (
    ((!version ||
      String(version).replace(/^v/, "") === data.gameVersion.slice(1)) &&
      pools[act - 1]) ||
    fallback
  );
}
function roomType(pool, u, combat, juzu) {
  if (u < combat) return juzu ? "event" : "normal";
  const v = (u - combat) / (1 - combat);
  return v < pool.shop
    ? "shop"
    : v < pool.shop + pool.treasure
      ? "treasure"
      : "event";
}
function eventGrowth({
  card = 0,
  curse = 0,
  relic = 0,
  upgrade = 0,
  remove = 0,
  transform = 0,
}) {
  return (
    growth.card[0] * (Math.min(card, 2) - curse) +
    growth.relic[0] * relic +
    growth.upgrade[0] *
      (upgrade + Math.min(remove, 2) + 0.5 * Math.min(transform, 2))
  );
}
module.exports = { unknownPool, roomType, eventGrowth };
