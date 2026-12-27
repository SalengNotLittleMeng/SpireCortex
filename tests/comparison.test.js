const { test } = require("node:test");
const assert = require("node:assert/strict");
const normalize = require("../backend/src/core/normalize");
const candidates = require("../backend/src/agents/deck/candidates");
const MapAgent = require("../backend/src/agents/map/map.agent");
const Deck = require("../backend/src/agents/deck/deck.agent");
const plan = require("../backend/src/coordination/model-planner");
const submit = require("./strategy.fixture");
const coord = { row: 1, col: 0 };
const state = normalize({
  overlay: {
    type: "card_selection",
    isCardReward: true,
    cards: [{ index: 2, name: "卡A" }],
  },
  available_commands: [{ type: "select_card", cardIndex: 2 }, { type: "skip" }],
  player: { deck: [], hp: 30, maxHp: 70 },
  actMap: {
    startCoords: [coord],
    bossCoord: coord,
    nodes: [{ type: "Boss", coord }],
  },
});
function row(loss) {
  return {
    version: "test",
    damage: Object.fromEntries(
      ["normal", "group", "elite", "boss"].map((k) => [
        k,
        { quantiles: [loss, loss] },
      ]),
    ),
  };
}
test("奖励与跳过独立，非奖励和多选不改卡组", () => {
  const choices = candidates(state);
  assert.deepEqual(
    choices.map((c) => c.label),
    ["卡A", "跳过"],
  );
  assert.deepEqual(
    choices.map((c) => c.state.player.deck.length),
    [1, 0],
  );
  for (const data of [
    { isCardReward: false },
    { isCardReward: true, maxSelect: 2 },
    {},
  ])
    assert.deepEqual(candidates({ ...state, data }), []);
  assert.equal(state.player.deck.length, 0);
});
test("无模型、预测缺项和失败都使用一份共享路线", async () => {
  for (const provider of [
    null,
    { predictBatch: () => [row(0)] },
    {
      predictBatch: () => {
        throw Error();
      },
    },
  ]) {
    const output = await new MapAgent(provider).compare(
      state,
      candidates(state),
    );
    assert.equal(output.shared, true);
    assert.equal(output.groups.length, 1);
    assert.ok(output.reason);
    assert.equal(output.groups[0].routes[0].actionId, undefined);
  }
});
test("批量预测绑定动作，禁止使用另一个候选的路线", async () => {
  let calls = 0;
  const provider = {
    predictBatch(states) {
      calls++;
      assert.equal(states.length, 2);
      return [row(0), row(100)];
    },
  };
  const run = (id) =>
    plan(
      state,
      {},
      {
        plan: ({ strategy }) => {
          const groups = strategy.comparison.groups;
          assert.deepEqual(
            groups.map((g) => g.routes[0].projection.nearRisk),
            [0, 1],
          );
          return submit(id, groups[0].routes[0].routeId);
        },
      },
      { Map: new MapAgent(provider), Deck: new Deck() },
    );
  assert.equal((await run("a0")).pick.id, "a0");
  assert.equal(calls, 1);
  await assert.rejects(run("a1"), /路线与当前动作不匹配/);
});
test("无地图时仍能比较选项，拒绝伪造路径", async () => {
  const result = await new MapAgent().compare(
    { ...state, actMap: null },
    candidates(state),
  );
  assert.deepEqual(result.groups[0].routes, []);
  assert.equal(result.choices.length, 2);
});
