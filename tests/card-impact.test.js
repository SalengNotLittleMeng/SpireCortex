const test = require("node:test");
const assert = require("node:assert/strict");
const normalize = require("../backend/src/core/normalize");
const { compare, evaluate } = require("../backend/src/evaluation/cards");
const { registry } = require("../backend/src/coordination/tool-registry");
const { evaluator } = require("../backend/src/evaluation/cards/impact");
const player = {
  deck: [
    ...Array.from({ length: 5 }, () => ({ id: "STRIKE_SILENT" })),
    { id: "DEFEND_SILENT" },
  ],
  relics: [],
  potions: [],
};
function reward() {
  return normalize({
    player,
    overlay: {
      type: "card_selection",
      isCardReward: true,
      cards: [
        { id: "DEFEND_SILENT", index: 4, upgradeLevel: 1 },
        { id: "ACCURACY", index: 9 },
      ],
    },
    available_commands: [
      { type: "select_card", cardIndex: 4 },
      { type: "select_card", cardIndex: 9 },
      { type: "skip" },
    ],
  });
}
function shop() {
  return normalize({
    player,
    context: "shop",
    shop: {
      items: [
        { index: 7, type: "card", name: "精准", id: "ACCURACY", cost: 130 },
        { index: 12, type: "card", id: "BLADE_DANCE", cost: 50, energyCost: 0 },
        { index: 3, type: "potion", id: "CUNNING_POTION" },
      ],
    },
    available_commands: [7, 12, 3].map((itemIndex) => ({
      type: "shop_buy",
      itemIndex,
    })),
  });
}
test("奖励对照当前牌组，仅在副本加牌，升级防御、重复牌和跳过", () => {
  const state = reward(),
    copy = structuredClone(state);
  const {
    base,
    rows: [block, power, skip],
  } = compare(state);
  assert.equal(block.delta.block, 8);
  assert.equal(block.cards[0].copies, 1);
  assert.ok(block.after.noRecognizedBlock < base.noRecognizedBlock);
  assert.deepEqual(skip.after, base);
  assert.deepEqual(skip.delta, {});
  assert.equal(power.reviewDirection, true);
  assert.equal(power.conditions[0].status, "未识别到来源");
  assert.ok(evaluate(state, { actionIds: ["a0", "a1"] }).error);
  assert.deepEqual(state, copy);
  state.data.isCardReward = false;
  assert.equal(compare(state), null);
});
test("商店价格不计入能量，同店两张牌组合可以补齐条件", async () => {
  const state = shop();
  const report = compare(state);
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows[0].gold, 130);
  assert.equal(report.rows[0].cards[0].cost, 1);
  assert.equal(report.rows[1].cards[0].cost, 0);
  assert.equal(report.rows[1].delta.draw, undefined);
  const invoke = registry({ state, memory: {} });
  const combo = await invoke({
    tool: "evaluateCards",
    args: { actionIds: ["a0", "a1"] },
  });
  assert.equal(combo.conditions[0].status, "本次补齐");
  assert.equal(combo.after.size, 8);
  assert.ok(evaluate(state, { actionIds: ["a1", "a1"] }).error);
  assert.ok(evaluate(state, { actionIds: ["a2"] }).error);
});
test("临时药水和长期来源分开，增强牌不算来源", () => {
  const add = (extra) =>
    evaluator({ ...player, ...extra }).add([{ id: "ACCURACY" }]).conditions[0];
  assert.equal(
    add({ potions: [{ id: "CUNNING_POTION" }] }).status,
    "仅药水临时提供",
  );
  assert.equal(add({ relics: [{ id: "NINJA_SCROLL" }] }).status, "已有来源");
  assert.equal(add({ deck: [{ id: "ACCURACY" }] }).status, "未识别到来源");
  assert.equal(
    evaluator({ ...player, deck: [{ id: "ACCURACY" }] }).add([
      { id: "BLADE_DANCE" },
    ]).reviewDirection,
    true,
  );
});
test("文字事件不猜奖励，允许明确假设，保留未知与条件效果", () => {
  const state = normalize({
    player,
    context: "event",
    event: { options: [{ description: "可能获得精准" }] },
    available_commands: [{ type: "select_event_option", optionIndex: 0 }],
  });
  assert.equal(compare(state), null);
  const hypothetical = evaluate(state, { cardIds: ["精准", "刀刃之舞"] });
  assert.equal(hypothetical.hypothetical, true);
  assert.equal(hypothetical.conditions[0].status, "本次补齐");
  assert.ok(evaluate(state, { cardIds: ["混淆测试卡"] }).error);
  state.data.options[0].grantedCard = {
    id: "UNKNOWN",
    description: "如果满足条件，造成100点伤害。",
    cost: "X",
  };
  const row = compare(state).rows[0];
  assert.equal(row.delta.damage, undefined);
  assert.equal(row.after.averageCost, 1);
  assert.equal(row.cards[0].coverage, "unresolved");
});
test("规则策略不会仅因牌名选取没有持续来源的精准", () => {
  const state = reward();
  const impact = compare(state);
  const scenarios = require("../backend/src/coordination/plan")(
    state.actions
      .slice(1)
      .map((a) => ({ ...a, score: a.cmd.type === "skip" ? 10 : 40 })),
    {
      Map: { data: { routes: [] } },
      Event: { data: { options: [] } },
      CardImpact: { data: impact },
      Resources: { data: {} },
      Deck: { data: {} },
    },
  );
  assert.equal(scenarios[0].actionId, "a2");
});
test("商店和战略层共享加牌分析，无需单独卡牌模型调用", async (t) => {
  const gate = require("../backend/src/providers/model-gate");
  const Policy = require("../backend/src/policies/llm.policy");
  const submit = require("./strategy.fixture");
  const planner = require("../backend/src/coordination/model-planner");
  gate.enable();
  t.after(() => gate.disable());
  const inputs = [];
  const policy = new Policy({
    complete(messages) {
      const input = JSON.parse(messages[1].content);
      inputs.push(input);
      if (input.shop)
        return { shopReview: { summary: "比较小刀来源", plans: [] } };
      return submit("a0");
    },
  });
  const state = shop();
  state.player = { ...state.player, gold: 200 };
  const result = await planner(state, {}, policy, { Deck: {} });
  assert.equal(inputs.length, 2);
  assert.deepEqual(inputs[0].cardImpact, inputs[1].strategy.cardImpact);
  assert.equal(result.planning.reports.CardImpact.data.rows.length, 2);
});
