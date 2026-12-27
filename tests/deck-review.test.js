const test = require("node:test"),
  assert = require("node:assert/strict");
const { metrics, miss } = require("../backend/src/agents/deck/metrics");
const {
  Assessment,
  analyze,
} = require("../backend/src/agents/deck/assessment");
const gate = require("../backend/src/providers/model-gate");
const player = {
  deck: [
    { id: "STRIKE_SILENT" },
    {
      type: "Attack",
      cost: 2,
      description: "造成8点伤害。如果弃牌，造成9点伤害。",
    },
    {
      type: "Power",
      cost: 2,
      description: "每回合获得9点格挡。",
      variables: { Block: 9 },
    },
  ],
};
test("条件收益与持续格挡不计入直接值", () => {
  const d = metrics(player);
  assert.equal(d.damage, 14);
  assert.equal(d.block, 0);
  assert.deepEqual(d.coverage, { full: 1, partial: 1, unresolved: 1 });
  assert.equal(d.multipleHighCost, 1);
  assert.ok(Math.abs(miss(20, 5) - 0.1937) < 0.0001);
  assert.equal(metrics({ deck: [{}] }).noAttack, null);
});
test("开关、结构缓存、跨局隔离和无效答复降级", async (t) => {
  const state = { player, act: 1 },
    a = new Assessment(),
    d = await analyze(state);
  let n = 0;
  const deckReview = {
    assessment: require("./strategy.fixture")("a0").strategy.deck.assessment,
    primaryProblems: [],
    constructionNeeds: [],
    potentialDirections: [],
    compensations: [],
    uncertainties: [],
    strategicWarnings: [],
  };
  const provider = {
    complete() {
      n++;
      return { deckReview };
    },
  };
  const review = (runId = "one") => a.review(state, { runId }, provider, d);
  await review();
  assert.equal(n, 0);
  gate.enable();
  t.after(() => gate.disable());
  assert.ok((await review()).review);
  player.hp = 5;
  assert.ok((await review()).cached);
  assert.equal(n, 1);
  await review("two");
  assert.equal(n, 2);
  provider.complete = () => ({});
  assert.ok((await review("three")).warning);
});
test("真实编排传入特殊机制、汇总用量，回合内不重复付费", async (t) => {
  gate.enable();
  t.after(() => gate.disable());
  const plan = require("../backend/src/coordination/model-planner");
  const Policy = require("../backend/src/policies/llm.policy");
  const Deck = require("../backend/src/agents/deck/deck.agent");
  const submit = require("./strategy.fixture");
  const state = {
    agent: "Event",
    scene: "event",
    act: 1,
    player: {
      deck: [
        {
          type: "Attack",
          description: "造成{Damage:diff()}点伤害。每当弃牌时获得格挡。",
          variables: { Damage: 7 },
        },
      ],
    },
    actions: [{ id: "a0" }],
  };
  const specialists = { Deck: new Deck() };
  let calls = 0;
  const policy = new Policy({
    complete(messages) {
      const input = JSON.parse(messages[1].content);
      if (input.metrics) {
        calls++;
        assert.equal(input.metrics.damage, 7);
        assert.equal(input.metrics.cards[0].coverage, "partial");
        return {
          usage: { total_tokens: 22 },
          deckReview: {
            assessment: submit("a0").strategy.deck.assessment,
            primaryProblems: [],
            constructionNeeds: [],
            potentialDirections: [],
            compensations: [],
            uncertainties: [],
            strategicWarnings: [],
          },
        };
      }
      assert.ok(input.strategy.deckReport.review);
      return { ...submit("a0"), usage: { total_tokens: 8 } };
    },
  });
  const run = () => plan(state, { runId: "r" }, policy, specialists);
  assert.equal((await run()).usage.total_tokens, 30);
  assert.equal((await run()).usage.total_tokens, 8);
  assert.equal(calls, 1);
});

test("猎手标准起手跳过模型，遗物、升级、附魔与版本变化拒用预设", async (t) => {
  gate.enable();
  t.after(() => gate.disable());
  const s = {
    character: "SILENT",
    act: 1,
    gameVersion: "v0.113.1",
    playerCount: 1,
    player: { relics: [{ id: "RING_OF_THE_SNAKE" }], deck: [] },
  };
  for (const [id, n, cost, variables] of [
    ["STRIKE_SILENT", 5, 1, { Damage: 6 }],
    ["DEFEND_SILENT", 5, 1, { Block: 5 }],
    ["NEUTRALIZE", 1, 0, { Damage: 3, WeakPower: 1 }],
    ["SURVIVOR", 1, 1, { Block: 8 }],
  ]) {
    for (let i = 0; i < n; i++)
      s.player.deck.push({ id, cost, variables, upgradeLevel: 0 });
  }
  let calls = 0;
  const a = new Assessment();
  const result = await a.review(
    s,
    { runId: "start" },
    {
      complete() {
        calls++;
      },
    },
    await analyze(s),
  );
  assert.equal(result.reviewSource, "猎手初始预设");
  assert.equal(calls, 0);
  const check = require("../backend/src/agents/deck/starter");
  for (const change of [
    (x) => x.player.relics.push({ id: "OTHER" }),
    (x) => x.player.deck[0].upgradeLevel++,
    (x) => (x.player.deck[0].enchantmentId = "TEST"),
    (x) => (x.gameVersion = "unknown"),
  ]) {
    const other = structuredClone(s);
    change(other);
    assert.equal(check(other), undefined);
  }
});
test("战略文案与血量不刷新结构缓存，实际牌组变化会重新调用", async (t) => {
  gate.enable();
  t.after(() => gate.disable());
  const s = {
    act: 1,
    player: { deck: [{ id: "STRIKE_SILENT" }], hp: 60, relics: [] },
  };
  const a = new Assessment();
  let calls = 0;
  const provider = {
    complete() {
      calls++;
      return {
        deckReview: {
          assessment:
            require("./strategy.fixture")("a0").strategy.deck.assessment,
          primaryProblems: [],
          constructionNeeds: [],
          potentialDirections: [],
          compensations: [],
          uncertainties: [],
          strategicWarnings: [],
        },
      };
    },
  };
  const run = async (goal) =>
    a.review(
      s,
      { runId: "cache", activePlan: { strategy: { currentObjective: goal } } },
      provider,
      await analyze(s),
    );
  await run("保血");
  s.player.hp = 10;
  s.floor = 3;
  assert.equal((await run("打精英")).cached, true);
  assert.equal(calls, 1);
  s.player.relics.push({ id: "BIG_MUSHROOM" });
  await run("保血");
  assert.equal(calls, 2);
  s.player.deck.push({ id: "SHIV" });
  await run("保血");
  assert.equal(calls, 3);
  const m = metrics(s.player);
  m.cards.length = 0;
  assert.equal(metrics(s.player).cards.length, 2);
});
