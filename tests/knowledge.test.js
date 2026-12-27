const test = require("node:test");
const assert = require("node:assert/strict");
const { toolsFor } = require("../backend/src/knowledge/service");
const { registry } = require("../backend/src/coordination/tool-registry");
const { validate } = require("../backend/src/agents/strategy/contract");
const submit = require("./strategy.fixture");
const state = {
  character: "SILENT",
  actions: [{ id: "a0" }],
  player: {
    deck: [
      { name: "刀刃之舞+", cost: 0, description: "实机小刀文本" },
      { name: "刀刃之舞" },
      { name: "未知卡", description: "保留现场数据" },
    ],
    relics: [{ name: "忍术卷轴" }],
  },
};
const tools = toolsFor(state);
test("静态库按名称、英文及 ID 检索，保留升级和引用但不预设价值", () => {
  const cards = tools.get_cards({
    ids: ["精准", "Blade Dance", "CARD.SHIV"],
  }).items;
  assert.deepEqual(
    cards.map((x) => x.id),
    ["ACCURACY", "BLADE_DANCE", "SHIV"],
  );
  assert.ok(
    cards
      .slice(0, 2)
      .every(
        (c) => c.references.includes("card:SHIV") && !c.score && !c.mechanics,
      ),
  );
  assert.equal(
    tools.get_card({ cardId: "必备工具", upgraded: true }).items[0]
      .requestedUpgrade.cost,
    0,
  );
  assert.ok(
    tools
      .get_references({ entityId: "SHIV", limit: 20 })
      .mentionedBy.items.some((x) => x.name === "精准"),
  );
  assert.equal(tools.get_keyword({ keyword: "中毒" }).items[0].id, "POISON");
  assert.ok(tools.get_relic({ relicId: "忍术卷轴" }).items[0].description);
  assert.equal(tools.get_relics({ ids: ["纸鹤", "忍术卷轴"] }).items.length, 2);
  assert.ok(tools.search_relics({ keyword: "小刀" }).total > 0);
  assert.ok(
    tools.search_cards({ scope: "CHARACTER_POOL", keyword: "小刀" }).total > 0,
  );
});
test("当前卡组保留重复牌、实机费用及描述，查询不修改状态", () => {
  const before = structuredClone(state);
  const rows = tools.search_cards({ scope: "CURRENT_DECK", keyword: "小刀" });
  assert.equal(rows.total, 2);
  assert.equal(rows.items[0].cost, 0);
  assert.equal(rows.items[0].description, "实机小刀文本");
  assert.equal(tools.get_deck_details({ offset: 2 }).items[0].name, "未知卡");
  assert.equal(tools.get_player_relics({}).items[0].name, "忍术卷轴");
  assert.ok(toolsFor({}).get_deck_details({}).unavailable);
  assert.ok(tools.search_cards({ limit: 500 }).error);
  assert.deepEqual(state, before);
});
test("ReAct 读取本地卡牌后提交五端口战略，缺少端口时拒绝", async () => {
  const invoke = registry({ state, memory: {} });
  const react = require("../backend/src/coordination/react-engine");
  const response = await react(
    { state, strategy: { plan: null }, invoke },
    {
      complete(messages) {
        const { round, observations } = JSON.parse(messages[1].content);
        if (round === 1)
          return {
            calls: [{ tool: "get_card", args: { cardId: "刀刃之舞" } }],
          };
        assert.equal(observations[0].result.items[0].id, "BLADE_DANCE");
        return submit("a0");
      },
    },
  );
  validate(response, state, new Map());
  delete response.strategy.deck.assessment.ceiling;
  assert.throws(() => validate(response, state, new Map()));
});
