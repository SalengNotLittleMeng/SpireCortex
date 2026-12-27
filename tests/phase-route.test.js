const test = require("node:test"),
  assert = require("node:assert/strict");
const reuse = require("../backend/src/coordination/route-reuse");
const phase = require("../backend/src/coordination/decision-context");
const plan = require("../backend/src/coordination/model-planner");
const {
  buildContext,
} = require("../backend/src/coordination/strategy-context");
function map() {
  const [o, a, b, end] = [0, 1, 2, 3].map((col, i) => ({
    row: [0, 1, 1, 2][i],
    col,
  }));
  return {
    act: 1,
    seed: "same",
    scene: "map",
    agent: "Map",
    player: { hp: 60, maxHp: 70, gold: 80, relics: [], deck: [] },
    currentCoord: o,
    actMap: {
      currentCoord: o,
      bossCoord: end,
      nodes: [
        { coord: o, children: [a, b] },
        { coord: a, children: [end] },
        { coord: b, children: [end] },
        { coord: end },
      ],
    },
    map: { availableNodes: [{ coord: a }, { coord: b }] },
    actions: [0, 1].map((index) => ({
      id: "a" + index,
      cmd: { type: "select_map_node", index },
    })),
    data: {},
  };
}
test("路线复用在卡组评估之前，重大变化、偏航和断路失效", async () => {
  const s = map(),
    m = {
      activePlan: {
        act: 1,
        routePath: ["1:1", "2:3"],
        routeBaseline: reuse.baseline(s),
      },
    };
  s.player.hp -= 3;
  const result = await plan(s, m, {}, {});
  assert.equal(result.policy, "route");
  assert.equal(result.pick.id, "a0");
  for (const change of [
    (v) => (v.player.hp = 20),
    (v) => (v.seed = "other"),
    (v) => (v.act = 2),
    (v) => v.player.relics.push("new"),
    (v) => v.player.deck.push({ id: "WRAITH_FORM" }),
    (v) => (v.player.gold = 0),
    (v) => (v.currentCoord = { row: 1, col: 2 }),
    (v) => (v.actMap.nodes[1].children = []),
  ]) {
    const other = structuredClone(s);
    change(other);
    assert.equal(reuse.cached(other, m), undefined);
  }
  assert.equal(
    reuse.cached(s, {
      ...m,
      situation: { channels: { HEALTH: { pending: {}, priority: 1 } } },
    }),
    undefined,
  );
});
test("仅完整搜索且三种方案首步一致才走快速决策，不替玩家承诺后续分支", () => {
  const s = map(),
    r = {
      complete: true,
      simulation: {},
      routes: [1, 2, 3].map((i) => ({
        path: ["1:1", "2:" + i],
        actionId: "a0",
        projection: { risk: 0 },
      })),
    };
  assert.deepEqual(reuse.consensus(s, r).path, ["1:1"]);
  assert.equal(reuse.consensus(s, { ...r, limited: true }), undefined);
  assert.equal(reuse.consensus(s, { ...r, complete: false }), undefined);
  r.routes[2].actionId = "a1";
  assert.equal(reuse.consensus(s, r), undefined);
});
test("Boss选牌清理战后血线、旧目标及地图工具；先古仍可查看未来风险", async () => {
  for (const boss of [true, false]) {
    const s = map();
    s.scene = boss ? "card_selection" : "event";
    s.agent = boss ? "Deck" : "Event";
    s.data = { isCardReward: boss };
    s.floorHistory = [{ chapter: 0, room: boss ? "Boss" : "Ancient" }];
    s.player.hp = boss ? 4 : 70;
    const memory = {
      activePlan: { strategy: { currentObjective: "OLD_HP" } },
      history: [{ hp: 60 }, { hp: 4 }],
      situation: { channels: { HEALTH: {} } },
    };
    let checked = false;
    await assert.rejects(
      plan(
        s,
        memory,
        {
          plan: async (input) => {
            const resources = await input.invoke({ tool: "resources" });
            assert.equal(resources.hp, undefined);
            assert.ok((await input.invoke({ tool: "history" })).unavailable);
            if (boss)
              for (const tool of [
                "map",
                "routes",
                "compareRewards",
                "simulate",
              ])
                assert.ok((await input.invoke({ tool })).unavailable);
            const x = buildContext(input, 1, false, [
              {
                tool: "compareEvent",
                result: { hp: 4, finalHp: 32, risk: 0.12 },
              },
            ]);
            assert.equal(x.player.hp, undefined);
            assert.equal(x.mapAvailable, !boss);
            assert.equal(x.observations[0].result.hp, undefined);
            assert.equal(x.observations[0].result.risk, 0.12);
            assert.ok(!JSON.stringify(x).includes("OLD_HP"));
            assert.equal(
              x.strategy.phase,
              boss ? "BOSS_REWARD" : "ACT_START_ANCIENT",
            );
            checked = true;
            throw Error("checked");
          },
        },
        { Deck: {} },
      ),
      /checked/,
    );
    assert.ok(checked);
    assert.equal(s.player.hp, boss ? 4 : 70);
  }
});
test("普通战后选牌保留原始风险信息", () => {
  const s = {
    scene: "card_selection",
    data: { isCardReward: true },
    floorHistory: [{ room: "Monster" }],
  };
  assert.equal(phase.phase(s), null);
  assert.equal(phase.blocked(null, "routes"), false);
});
