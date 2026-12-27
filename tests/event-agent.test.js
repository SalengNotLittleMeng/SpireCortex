const test = require("node:test");
const assert = require("node:assert/strict");
const {
  library,
  rules,
  lookup,
  match,
} = require("../backend/src/knowledge/events");
const { toolsFor } = require("../backend/src/knowledge/service");
const EventAgent = require("../backend/src/agents/event/event.agent");
const normalize = require("../backend/src/core/normalize");
const plan = require("../backend/src/coordination/model-planner");
const Policy = require("../backend/src/policies/llm.policy");
const submit = require("./strategy.fixture");
const agent = new EventAgent();
function frame(eventId, options, data = {}) {
  return normalize({
    context: "event",
    eventId,
    player: { hp: 27, maxHp: 70, gold: 100 },
    event: { options, ...data },
    available_commands: options.map((o, i) => ({
      type: "select_event_option",
      optionIndex: o.index ?? i,
    })),
  });
}
function option(eventId, opt, data) {
  return agent.analyze({ state: frame(eventId, [opt], data) }).options[0];
}
test("all localized event choices map to keyed resource records", () => {
  const tools = toolsFor({ gameVersion: library.version });
  assert.equal(tools.search_events({}).total, 71);
  assert.equal(tools.search_events({ relicOptions: true }).total, 105);
  assert.equal(tools.get_event({ eventId: "涅奥" }).items[0].id, "NEOW");
  assert.equal(
    tools.get_event({ eventId: "COLOSSAL_FLOWER", page: "INITIAL" }).items[0]
      .options.length,
    2,
  );
  assert.equal(Object.keys(rules).length, 327);
  for (const [key, t] of Object.entries(library.templates)) {
    const row = rules[key];
    assert.equal(row.title, t.title);
    assert.equal(row.description, t.description);
    assert.ok(row.gains.length + row.costs.length + row.effects.length, key);
    const e = lookup(t.relicId ? "NEOW" : key.split(".")[0]);
    if (e)
      assert.equal(
        match(
          e,
          {},
          { descriptionKey: t.relicId ? key : key + ".description" },
        ),
        key,
      );
    for (const item of [...row.gains, ...row.costs])
      if (item.amount.variable)
        assert.ok(
          (t.title + t.description).includes(item.amount.variable),
          key,
        );
  }
});
test("rendered title costs override defaults, locks and action index remain distinct", () => {
  const s = frame(
    "RANWID_THE_ELDER",
    [
      { index: 2, label: "锁定", locked: true },
      { index: 5, label: "给他60金币", description: "获得一件随机遗物。" },
    ],
    { variables: { Gold: 40 } },
  );
  assert.equal(s.actions.length, 1);
  const result = agent.analyze({ state: s }).options[0];
  assert.equal(result.id, "a0");
  assert.equal(result.costs[0].amount, 60);
  assert.equal(result.projection.gold, 40);
  assert.equal(result.gains[0].resource, "RELIC");
  assert.equal(result.gold, false);
});
test("same title requires page identity and unknown costs are not zero", () => {
  const row = option(
    "COLOSSAL_FLOWER",
    { label: "采集花蜜" },
    {
      pageKey: "COLOSSAL_FLOWER.pages.REACH_DEEPER_1.description",
      variables: { Prize1: 10, Prize2: 34 },
    },
  );
  assert.equal(row.gains[0].amount, 34);
  assert.equal(option("COLOSSAL_FLOWER", { label: "采集花蜜" }).key, undefined);
  const price = option("LUMINOUS_CHOIR", { label: "供奉" });
  assert.equal(price.costs[0].amount, null);
  assert.equal(price.projection.gold, null);
  const changed = option("LUMINOUS_CHOIR", {
    label: "供奉",
    description: "失去30点生命。",
  });
  assert.equal(changed.projection.hp, -3);
  assert.equal(changed.gains.length, 0);
});
test("ancient relic effects and delayed or combat rewards remain conditional", () => {
  const row = option("NEOW", {
    label: "涅奥骨骰",
    description: "获得2件随机涅奥遗物。将1张随机诅咒加入你的牌组。",
  });
  assert.equal(row.relicId, "NEOWS_BONES");
  assert.equal(row.gains[0].amount, 2);
  assert.equal(row.costs[0].amount, 1);
  const delayed = option("WELCOME_TO_WONGOS", {
    label: "旺购的神秘盲盒",
    description: "支付55金币。在3场战斗后获得2个随机遗物。",
  });
  assert.equal(delayed.gains[0].resource, "DELAYED_RELIC");
  assert.equal(delayed.gains[0].combats, 3);
  const combat = option("DENSE_VEGETATION", {
    label: "休息",
    description: "回复15点生命。进入战斗。",
  });
  assert.equal(combat.projection.hp, 42);
  assert.ok(combat.projection.warnings.length);
});
test("strategy revises option after changing reserves and consulting a second tool", async () => {
  const state = frame(
    "COLOSSAL_FLOWER",
    [
      { label: "采集花蜜", description: "获得30金币。" },
      { label: "深入探索", description: "深入。失去5点生命。" },
    ],
    { pageKey: "COLOSSAL_FLOWER.pages.INITIAL.description" },
  );
  state.actMap = { nodes: [] };
  const original = structuredClone(state);
  const specialists = {
    Event: agent,
    Map: {
      analyze: async ({ state: s }) => ({
        routes: [
          { type: "路线", path: ["2:1"], projection: { finalHp: s.player.hp } },
        ],
      }),
    },
  };
  let round = 0;
  const provider = {
    complete(messages) {
      const ctx = JSON.parse(messages[1].content);
      assert.equal(ctx.strategy.event.options[1].projection.hp, 22);
      if (++round === 1)
        return {
          calls: [
            {
              tool: "compareEvent",
              args: { actionIds: ["a1"], reserveHp: 20, routes: true },
            },
          ],
        };
      if (round === 2) {
        assert.equal(ctx.observations[0].result.results[0].hpMargin, 2);
        return {
          calls: [
            { tool: "resources" },
            {
              tool: "compareEvent",
              args: { actionIds: ["a0", "a1"], reserveHp: 25, routes: true },
            },
          ],
        };
      }
      const rows = ctx.observations.at(-1).result.results;
      assert.equal(rows[1].hpMargin, -3);
      return submit("a0", rows[0].routes[0].routeId);
    },
  };
  const result = await plan(state, {}, new Policy(provider), specialists);
  assert.equal(result.pick.id, "a0");
  assert.equal(result.planning.reports.Event.data.rounds.length, 2);
  assert.deepEqual(state, original);
});
test("passive and delayed gains never raise current resources", () => {
  const fishing = option("NEOW", {
    label: "钓鱼竿",
    description: "每3场普通战斗，随机升级你牌组中的一张牌。",
  });
  assert.equal(fishing.gains[0].interval, 3);
  const humidifier = option(
    "NEOW",
    { descriptionKey: "STONE_HUMIDIFIER.description" },
    { variables: { MaxHp: 5 } },
  );
  assert.equal(humidifier.projection.maxHp, 70);
  assert.equal(humidifier.gains[0].amount, 5);
});
