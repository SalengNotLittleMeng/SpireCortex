const react = require("../backend/src/coordination/react-engine");
const plan = require("../backend/src/coordination/model-planner");
const submit = require("./strategy.fixture");
const test = require("node:test");
const assert = require("node:assert/strict");
const gate = require("../backend/src/providers/model-gate");
const Review = require("../backend/src/agents/deck/reward-review");
const { compare } = require("../backend/src/evaluation/cards");
const { registry } = require("../backend/src/coordination/tool-registry");
function setup(t) {
  gate.enable();
  t.after(() => gate.disable());
  const simple = {
    id: "S",
    cost: 1,
    description: "造成6点伤害。",
    type: "Attack",
  };
  const special = {
    id: "X",
    cost: 2,
    description: "每回合抽1张牌。",
    type: "Power",
  };
  const state = {
    scene: "card_selection",
    player: { deck: [simple], hp: 70, maxHp: 80, potions: [], relics: [] },
    data: {
      isCardReward: true,
      cards: [simple, special, { ...special }, { ...special, id: "Y" }],
    },
    actions: [0, 1, 2, 3, 4].map((i) => ({
      id: "a" + i,
      cmd: i === 4 ? { type: "skip" } : { type: "select_card", cardIndex: i },
    })),
  };
  const requests = [];
  const provider = {
    async complete(messages) {
      const input = JSON.parse(messages[1].content);
      requests.push(input);
      return {
        usage: { total_tokens: 50 },
        cardReviews: input.candidates.map(({ key }) => ({
          key,
          immediate: "评估" + requests.length,
          construction: {
            duplicates: "未知",
            energyCompetition: "增加",
            ceiling: "有条件",
          },
          longTerm: "成长",
          condition: "费用",
          skip: "保持稳定",
        })),
      };
    },
  };
  const memory = { runId: "run" };
  const specialists = { Deck: { rewardReview: new Review() } };
  function decision() {
    const data = compare(state);
    const budget = { deadline: Date.now() + 60000, usage: { total_tokens: 0 } };
    const invoke = registry({
      state,
      memory,
      specialists,
      provider,
      reports: { CardImpact: { data } },
    });
    return {
      data,
      budget,
      run: (mode = "NORMAL", actionIds) =>
        invoke(
          { tool: "reviewRewards", args: { mode, actionIds } },
          undefined,
          budget,
        ),
    };
  }
  return { decision, state, memory, provider, requests, specialists };
}
test("batch special cards, deduplicate copies, never cache contextual conclusions", async (t) => {
  const { decision, state, requests } = setup(t);
  const first = decision();
  await first.run();
  assert.equal(first.data.rows[0].source, "规则");
  assert.equal(requests[0].candidates.length, 2);
  assert.equal(first.data.rows[4].review, undefined);
  assert.equal(requests[0].scene, undefined);
  assert.equal(first.budget.usage.total_tokens, 50);
  state.player.hp = 8;
  state.player.potions = [{ id: "BLOCK_POTION" }];
  const low = decision();
  await low.run();
  assert.equal(requests.length, 1);
  assert.equal(low.data.rows[1].source, "缓存");
  await low.run("SCENARIO", ["a1"]);
  assert.equal(requests[1].scene.hp, 8);
  assert.equal(low.data.rows[1].scenario.immediate, "评估2");
  assert.equal(low.data.rows[1].review.immediate, "评估1");
  const next = decision();
  await next.run();
  assert.equal(next.data.rows[1].scenario, undefined);
  assert.equal(next.data.rows[1].review.immediate, "评估1");
  await next.run("REFRESH", ["a1"]);
  assert.equal(next.data.rows[2].review.immediate, "评估3");
  const refreshed = decision();
  await refreshed.run();
  assert.equal(refreshed.data.rows[2].review.immediate, "评估3");
  assert.equal(refreshed.data.rows[3].review.immediate, "评估1");
});
test("cache follows card identity across slots and invalidates on changes", async (t) => {
  const { decision, state, requests, memory } = setup(t);
  await decision().run();
  state.data.cards.reverse();
  await decision().run();
  assert.equal(requests.length, 1);
  state.data.cards[0].upgradeLevel = 1;
  await decision().run();
  assert.equal(requests[1].candidates.length, 1);
  state.player.deck[0].upgradeLevel = 1;
  await decision().run();
  state.player.relics.push({ id: "SOZU" });
  await decision().run();
  memory.runId = "new";
  await decision().run();
  assert.equal(requests.length, 5);
});
test("invalid choices, disabled gate, budget exhaustion and malformed refresh preserve cache", async (t) => {
  const { decision, provider, requests } = setup(t);
  const d = decision();
  assert.ok((await d.run("REFRESH", ["a4"])).error);
  assert.ok((await d.run("SCENARIO", ["illegal"])).error);
  gate.disable();
  await decision().run();
  gate.enable();
  const expired = decision();
  expired.budget.deadline = 0;
  await expired.run();
  assert.equal(requests.length, 0);
  await d.run();
  provider.complete = async () => ({ cardReviews: [] });
  await d.run("REFRESH");
  assert.ok(d.data.reviewWarning);
  const n = decision();
  await n.run();
  assert.equal(n.data.rows[1].review.immediate, "评估1");
});
test("strategy can recheck a risky choice via ReAct with shared usage and no cache pollution", async (t) => {
  const { state, memory, provider, specialists } = setup(t);
  specialists.Map = { compare: async () => ({ groups: [] }) };
  specialists.Deck.powerProfile = async () => ({});
  state.player.relics.push({ id: "SEAL_OF_GOLD" });
  state.player.gold = 226;
  const batch = provider.complete;
  let round = 0;
  provider.complete = async (messages) => {
    const input = JSON.parse(messages[1].content);
    if (input.candidates) return batch(messages);
    assert.equal(input.strategy.energySupply.effectiveEnergy, 4);
    assert.equal(input.strategy.rewardConstruction.sealOfGoldTurns, 75);
    const [scenario] = input.strategy.rewardConstruction.energyEconomy;
    assert.equal(scenario.energy, 4);
    assert.equal(scenario.regular.candidates[1].actionId, "a1");
    assert.equal(scenario.regular.candidates[1].otherPlayable, 1);
    assert.equal(input.strategy.cardImpact.rows[1].review.immediate, "评估1");
    assert.equal(
      input.strategy.cardImpact.rows[1].review.construction,
      undefined,
    );
    assert.equal(
      input.strategy.rewardConstruction.rows[1].judgment.energyCompetition,
      "增加",
    );
    if (++round === 1)
      return {
        calls: [
          {
            tool: "reviewRewards",
            args: { mode: "SCENARIO", actionIds: ["a1"] },
            purpose: "current risk",
          },
        ],
        usage: { total_tokens: 10 },
      };
    assert.equal(input.observations[0].result.rows[0].source, "局面复核");
    return { ...submit("a4"), usage: { total_tokens: 10 } };
  };
  const result = await plan(
    state,
    memory,
    { provider, plan: (input) => react(input, provider) },
    specialists,
  );
  assert.equal(result.pick.id, "a4");
  assert.equal(result.usage.total_tokens, 120);
  assert.equal(
    result.planning.reports.CardImpact.data.rows[1].scenario.immediate,
    "评估2",
  );
});

test("刀刃之舞独立伤害与小刀联动分开，按副本计算密度和抽齐概率", () => {
  const state = {
    scene: "card_selection",
    player: { deck: Array.from({ length: 9 }, () => ({ id: "S", cost: 1 })) },
    data: {
      isCardReward: true,
      cards: [
        { id: "BLADE_DANCE" },
        { id: "ACCURACY" },
        { id: "BLADE_DANCE", upgradeLevel: 1 },
      ],
    },
    actions: [0, 1, 2].map((i) => ({
      id: "a" + i,
      cmd: { type: "select_card", cardIndex: i },
    })),
  };
  const first = compare(state);
  assert.equal(first.rows[0].cards[0].generated.totalDamage, 12);
  assert.equal(first.rows[0].cards[0].generated.costEach, 0);
  assert.equal(first.rows[2].cards[0].generated.totalDamage, 16);
  assert.deepEqual(first.construction.rows[0].startupAfter.小刀, {
    sourceReady: 0.5,
    pairReady: 0,
  });
  state.player.deck.push({ id: "BLADE_DANCE" });
  const { skip, rows } = compare(state).construction;
  assert.equal(skip.density.小刀来源, 0.1);
  assert.equal(rows[0].densityDelta.小刀来源, 0.08182);
  assert.ok(rows[0].overlap.includes("小刀来源"));
  assert.equal(rows[1].startupAfter.小刀.pairReady, 0.18182);
  assert.deepEqual(rows[1].ceilingEvidence, ["小刀"]);
});
