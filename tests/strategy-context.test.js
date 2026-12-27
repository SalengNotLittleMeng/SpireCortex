const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildContext,
} = require("../backend/src/coordination/strategy-context");
function sample(scene) {
  const deck = Array.from({ length: 50 }, (_, i) => ({
    instanceId: "id" + i,
    id: "X",
    name: "牌",
    cost: 1,
    description: "造成伤害。".repeat(20),
    upgradeLevel: 0,
    removable: true,
  }));
  deck[45].upgradeLevel = 1;
  deck[46].enchantmentId = "E";
  deck[47].cost = 0;
  deck[48].removable = false;
  deck[49].id = "LAST";
  return {
    state: {
      scene,
      actions: [{ id: "a0" }, { id: "a1" }],
      data: { isCardReward: true, cards: [deck[1]] },
      player: { deck },
    },
    strategy: {
      protectedCards: [{ id: "X" }],
      deckReport: {
        review: { assessment: { damage: { status: "不足", evidence: ["A"] } } },
        upgrades: [{ instanceId: "id0" }],
        removal: { recommended: ["id1"] },
      },
    },
  };
}
test("大牌组完整分组，区分升级、费用、附魔和保护，保留末张", () => {
  const input = sample("map"),
    before = structuredClone(input);
  const c = buildContext(input, 1, false, []);
  assert.deepEqual(input, before);
  assert.equal(c.player.deck.length, 6);
  assert.equal(c.player.deck[0].count, 45);
  assert.equal(c.player.deck.at(-1).id, "LAST");
  assert.deepEqual(
    c.player.deck.find((x) => x.removable === false).instanceIds,
    ["id48"],
  );
  assert.equal(c.strategy.deckReport.upgrades, undefined);
  assert.deepEqual(c.strategy.deckReport.review.assessment.damage, {
    status: "不足",
  });
  assert.deepEqual(c.actions, input.state.actions);
});
test("操作场景保留目标、副本与完整端口证据", () => {
  for (const scene of ["rest", "shop", "event", "card_selection"]) {
    const input = sample(scene);
    if (scene === "card_selection")
      input.strategy.cardOperation = { instruction: "升级" };
    const c = buildContext(input, 1, false, []);
    assert.deepEqual(c.strategy.deckReport, input.strategy.deckReport);
    assert.equal(c.player.deck.flatMap((x) => x.instanceIds).length, 50);
  }
});
test("选牌保留独立构筑数据、所有路线绑定及风险，牌面不全时保留原选项", () => {
  const input = sample("card_selection");
  const s = input.strategy;
  s.cardImpact = {
    rows: [{ actionId: "a0", cards: [input.state.data.cards[0]] }],
  };
  s.rewardConstruction = {
    rows: [{ actionId: "a0", densityDelta: { draw: 0.1 } }],
  };
  s.comparison = {
    groups: ["a0", "a1"].map((candidateId, i) => ({
      candidateId,
      source: "相同来源",
      routes: [
        {
          candidateId,
          routeId: "r" + i,
          path: ["1:2", "2:3"],
          projection: { risk: i },
        },
      ],
    })),
  };
  assert.ok(buildContext(input, 1, false, []).options.cards);
  s.cardImpact.rows.push({ actionId: "a1", skip: true });
  const before = structuredClone(input);
  const c = buildContext(input, 2, false, []);
  assert.deepEqual(input, before);
  assert.equal(c.options.cards, undefined);
  assert.deepEqual(c.strategy.rewardConstruction, s.rewardConstruction);
  assert.deepEqual(c.strategy.cardImpact, s.cardImpact);
  assert.equal(c.strategy.comparison.paths.length, 1);
  assert.deepEqual(
    c.strategy.comparison.groups.map((g) => [
      g.candidateId,
      g.routes[0].routeId,
      g.routes[0].projection.risk,
    ]),
    [
      ["a0", "r0", 0],
      ["a1", "r1", 1],
    ],
  );
});

test("火堆按锻造和烹饪选项加载目标，事件按实际操作加载", () => {
  const input = sample("rest");
  const read = () => buildContext(input, 1, false, []).strategy.deckReport;
  input.strategy.rest = { choices: [{ option: "SMITH" }] };
  assert.ok(read().upgrades);
  assert.equal(read().removal, undefined);
  input.strategy.rest.choices = [{ option: "COOK" }];
  assert.ok(read().removal);
  assert.equal(read().upgrades, undefined);
  input.state.scene = "event";
  input.strategy.event = { options: [{ description: "获得金币。" }] };
  assert.equal(read().removal, undefined);
  input.strategy.event.options.push({ description: "移除一张牌。" });
  assert.ok(read().removal);
});
