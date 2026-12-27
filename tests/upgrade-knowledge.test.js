const test = require("node:test");
const assert = require("node:assert/strict");
const { toolsFor } = require("../backend/src/knowledge/service");
const { metrics } = require("../backend/src/agents/deck/metrics");
const { build } = require("../scripts/build-upgrades");
const cards = require("../backend/data/knowledge/cards.json");
const entries = require("../backend/data/knowledge/upgrades.json");
const tools = toolsFor({});
const get = (cardId) => tools.get_card_upgrade({ cardId }).items[0];
test("整库可重建，所有猎手记录有升级差异，未知与缺失不混淆", () => {
  assert.deepEqual(cards.map(build).filter(Boolean), entries);
  const ids = new Set(entries.map((r) => r.id));
  assert.equal(ids.size, entries.length);
  assert.ok(
    cards.filter((c) => c.pool === "silent").every((c) => ids.has(c.id)),
  );
  assert.ok(
    entries.every(
      (e) =>
        e.summary &&
        e.before.description &&
        e.after.description &&
        !e.after.description.includes("[]"),
    ),
  );
  assert.ok(tools.get_card_upgrade({ cardId: "WOUND" }).unavailable);
  assert.deepEqual(
    tools.get_card_upgrade({ cardId: "NO_CARD_HERE" }).candidates,
    [],
  );
});
test("降费与关键词改变保留原牌面，数字修复带来源", () => {
  const trade = get("必备工具");
  assert.equal(trade.after.cost, 0);
  assert.equal(trade.before.description, trade.after.description);
  assert.deepEqual(get("Apparition").after.keywords, ["消耗"]);
  assert.deepEqual(get("CALCULATED_GAMBLE").after.keywords, ["消耗", "保留"]);
  assert.deepEqual(get("DISCOVERY").after.keywords, []);
  assert.equal(get("爆发").source, "derived");
  assert.match(get("PRECISE_CUT").after.description, /16/);
  assert.equal(
    tools.get_card({ cardId: "AFTERIMAGE", upgraded: true }).items[0]
      .requestedUpgrade.summary,
    "新增 固有",
  );
});
test("区分抽牌、弃牌、小刀，保留多份实例并筛除不可升级项", () => {
  const deck = [
    "PREPARED",
    "PREPARED",
    "BLADE_DANCE",
    "REFLEX",
    "ACROBATICS",
  ].map((id, i) => ({
    id,
    instanceId: "c" + i,
    upgradeLevel: i === 3 ? 1 : 0,
    canUpgrade: i !== 4,
  }));
  const query = toolsFor({ player: { deck } }).search_upgrades;
  const result = query({ field: "draw" });
  assert.deepEqual(
    result.items.map((x) => x.instanceId),
    ["c0", "c1"],
  );
  assert.match(result.items[0].summary, /弃牌/);
  assert.equal(query({ keyword: "小刀" }).items[0].id, "BLADE_DANCE");
  assert.equal(query({ field: "draw", limit: 1 }).nextOffset, 1);
  assert.ok(query({ limit: 100 }).error);
});
test("已升级的卡组统计与查询优先采用实机文本和费用", () => {
  const player = {
    deck: [
      { id: "AFTERIMAGE", upgradeLevel: 1 },
      { id: "TOOLS_OF_THE_TRADE", upgradeLevel: 1 },
      {
        id: "TOOLS_OF_THE_TRADE",
        upgradeLevel: 1,
        cost: 3,
        description: "实机描述",
      },
    ],
  };
  const m = metrics(player);
  assert.equal(m.innate, 1);
  assert.equal(m.costs[0], 1);
  const rows = toolsFor({ player }).get_deck_details({}).items;
  assert.equal(rows[1].cost, 0);
  assert.equal(rows[2].cost, 3);
  assert.equal(rows[2].description, "实机描述");
});
