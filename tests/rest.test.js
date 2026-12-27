const { test } = require("node:test");
const assert = require("node:assert/strict");
const normalize = require("../backend/src/core/normalize");
const Rest = require("../backend/src/agents/rest/rest.agent");
const Deck = require("../backend/src/agents/deck/deck.agent");
const MapAgent = require("../backend/src/agents/map/map.agent");
const Planner = require("../backend/src/coordination/planner");
const modelPlan = require("../backend/src/coordination/model-planner");
const Strategy = require("../backend/src/agents/strategy/strategy.agent");
const submit = require("./strategy.fixture");
const { shortlist, order } = require("../backend/src/agents/deck/upgrades");
const coord = (row) => ({ row, col: 0 });
const deck = ["STRIKE_SILENT", "MAYHEM", "MAYHEM", "DEFEND_SILENT"].map(
  (id, i) => ({ id, instanceId: "c" + i }),
);
function scene(hp = 20) {
  return normalize({
    context: "rest",
    player: { deck, hp, maxHp: 70 },
    rest: {
      options: [
        { id: "HEAL", kind: "rest", healAmount: 27, name: "休息" },
        { id: "SMITH", kind: "smith", name: "升级" },
      ],
    },
    available_commands: ["HEAL", "SMITH"].map((option) => ({
      type: "rest_option",
      option,
    })),
    actMap: {
      currentCoord: coord(1),
      bossCoord: coord(4),
      nodes: ["RestSite", "Elite", "RestSite", "Boss"].map((type, i) => ({
        type,
        coord: coord(i + 1),
        children: [coord(i + 2)],
      })),
    },
  });
}
const specialists = {
  Deck: new Deck(),
  Map: new MapAgent({
    predictBatch: () => [
      {
        version: "test",
        damage: Object.fromEntries(
          ["normal", "group", "elite", "boss"].map((k) => [
            k,
            { quantiles: [30, 30] },
          ]),
        ),
      },
    ],
  }),
  Resources: new (require("../backend/src/agents/resource.agent"))(),
  Event: new (require("../backend/src/agents/event/event.agent"))(),
};
test("游戏回血按缺口截断，缺字段标记估算", () => {
  const s = scene(65);
  assert.equal(s.actions[0].label, "休息");
  assert.equal(Rest.options(s)[0].heal, 5);
  s.data.options = [];
  s.player.hp = 1;
  assert.equal(Rest.options(s)[0].heal, 21);
  assert.equal(Rest.options(s)[0].estimated, true);
});
test("升级差异、去重与合法实例", () => {
  const s = scene();
  const list = shortlist(s, {});
  assert.equal(list.length, 3);
  assert.equal(list[0].delta.cost, 1);
  assert.equal(list[0].costBefore, 2);
  assert.equal(
    order(list, { upgrades: [{ instanceId: "fake" }] })[0].id,
    "MAYHEM",
  );
  s.scene = "card_selection";
  s.data = {
    screen: "NDeckUpgradeSelectScreen",
    cards: [{ ...deck[2], index: 9 }],
  };
  s.actions = [{ id: "legal", cmd: { type: "select_card", cardIndex: 9 } }];
  assert.deepEqual(
    shortlist(s, {}).map((c) => [c.instanceId, c.actionId]),
    [["c2", "legal"]],
  );
});
test("火堆规则只模拟下个火堆前的一场战斗，危险休息，安全升级", async () => {
  const strategy = new Strategy();
  const planner = new Planner(specialists, strategy);
  for (const hp of [20, 65]) {
    const s = scene(hp);
    const result = await planner.decide(new Rest(), s, strategy.observe(s), {
      name: "rule",
    });
    const p = result.planning.reports.Rest.data.paths[0];
    assert.equal(p.steps, 1);
    assert.equal(p.base.risk, hp === 20 ? 1 : 0);
    assert.equal(p.healed.risk, 0);
    if (hp === 20) assert.equal(p.base.survivorHp, null);
    else assert.equal(p.healed.survivorHp - p.base.survivorHp, 5);
    assert.equal(result.pick.id, hp === 20 ? "a0" : "a1");
    assert.equal(s.player.hp, hp);
  }
});
test("战略层收到对比和可选路线，最终操作由战略层选择", async () => {
  const result = await modelPlan(
    scene(42),
    {},
    {
      plan: ({ strategy }) => {
        const p = strategy.rest.paths[0];
        assert.equal(p.healed.survivorHp - p.base.survivorHp, 27);
        return submit("a1", p.routeId);
      },
    },
    specialists,
  );
  assert.equal(result.pick.id, "a1");
});
test("地图不可见时按血量回退，不虚构风险或禁用动作", () => {
  const state = scene();
  const agent = new Rest();
  assert.equal(agent.analyze({ state }).plans[0].actionId, "a0");
  state.actions.shift();
  const report = agent.analyze({ state });
  assert.equal(report.plans[0].actionId, "a1");
  assert.deepEqual(report.paths, []);
});
test("特殊操作与无升级目标的合法性", () => {
  const s = scene();
  s.actions = [
    { id: "dig", label: "挖掘", cmd: { type: "rest_option", option: "DIG" } },
  ];
  const report = new Rest().analyze({ state: s });
  assert.equal(report.choices[0].kind, "special");
  assert.equal(report.plans[0].actionId, "dig");
  s.player.deck = deck.map((c) => ({ ...c, canUpgrade: false }));
  assert.deepEqual(shortlist(s, {}), []);
});
test("最后火堆包含 Boss 战，本次回血不会恢复超出上限的生命", async () => {
  const s = scene(65);
  s.actMap.nodes[0].children = [coord(4)];
  const data = await specialists.Map.analyze({ state: s });
  const p = data.routes[0].checkpoint;
  assert.equal(p.until, "Boss 战后");
  assert.equal(p.steps, 1);
  assert.equal(p.healed.survivorHp - p.base.survivorHp, 5);
});
function addOption(s, id, relic, counter) {
  s.actions.push({ id, label: id, cmd: { type: "rest_option", option: id } });
  if (relic) (s.player.relics ??= []).push({ id: relic, counter });
}
test("皇家枕头只叠加一次，实际回血受缺口限制", () => {
  const s = scene();
  s.player.relics = [{ id: "REGAL_PILLOW" }];
  s.data.options[0].healAmount = 36;
  assert.equal(Rest.options(s)[0].heal, 36);
  delete s.data.options[0].healAmount;
  assert.equal(Rest.options(s)[0].heal, 36);
  s.player.hp = 66;
  assert.equal(Rest.options(s)[0].heal, 4);
});
test("切肉刀需同时有遗物和两个可删除实例", () => {
  const s = scene(65);
  addOption(s, "COOK");
  const report = () => new Rest().analyze({ state: s });
  assert.equal(report().choices[2].targets, undefined);
  s.player.relics = [{ id: "MEAT_CLEAVER" }];
  assert.deepEqual(
    report().choices[2].targets.map((t) => t.instanceId),
    ["c0", "c3"],
  );
  assert.equal(report().choices[2].maxHpGain, 5);
  assert.equal(report().plans[0].actionId, "COOK");
  s.player.deck = deck.slice(1);
  assert.equal(report().choices[2].ready, false);
  assert.equal(report().plans[0].actionId, "a1");
});
test("壶铃根据已使用次数、攻击密度与紧急治疗需求评估", () => {
  const s = scene(65);
  addOption(s, "LIFT", "GIRYA", 2);
  const plan = () =>
    new Rest().analyze({ state: s, deck: { attacks: 6, size: 12 } }).plans[0];
  assert.equal(plan().actionId, "LIFT");
  s.player.hp = 5;
  assert.equal(plan().actionId, "a0");
  s.player.hp = 65;
  s.player.relics[0].counter = 3;
  assert.equal(plan().actionId, "a1");
});
test("微型帐篷每步刷新可用操作，战略层不会提前离开", async () => {
  const s = scene(65);
  s.player.relics = [{ id: "MINIATURE_TENT" }];
  addOption(s, "DIG", "SHOVEL");
  addOption(s, "KINDLE", "PUMPKIN_CANDLE", 0);
  s.actions.push({ id: "exit", cmd: { type: "proceed" } });
  const report = () => new Rest().analyze({ state: s });
  assert.deepEqual(
    new Set(report().plans[0].sequence),
    new Set(["a0", "a1", "DIG", "KINDLE"]),
  );
  s.actions = s.actions.filter((a) => a.id !== "DIG");
  assert.ok(!report().plans[0].sequence.includes("DIG"));
  await modelPlan(
    s,
    {},
    {
      plan: ({ state, strategy }) => {
        assert.ok(!state.actions.some((a) => a.id === "exit"));
        assert.ok(strategy.rest.tent);
        return submit("KINDLE", null);
      },
    },
    specialists,
  );
});
