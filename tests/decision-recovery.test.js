const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { TraceService, span } = require("../backend/src/tracing/trace.service");
const gate = require("../backend/src/providers/model-gate");
const Provider = require("../backend/src/providers/openai.provider");
const parse = require("../backend/src/providers/json-response");
const normalize = require("../backend/src/core/normalize");
const plan = require("../backend/src/coordination/model-planner");
const Policy = require("../backend/src/policies/llm.policy");
const submit = require("./strategy.fixture");
const { validate } = require("../backend/src/agents/strategy/contract");
const removal = require("../backend/src/agents/deck/removal");
const greed = {
  id: "GREED",
  name: "贪婪",
  instanceId: "g",
  keywords: ["Eternal"],
  removable: false,
};
const strike = { id: "STRIKE_SILENT", instanceId: "s", name: "打击" };
const state = {
  scene: "event",
  agent: "Event",
  data: {},
  player: { deck: [greed, strike] },
  actions: [{ id: "a0", cmd: { type: "select_event_option" } }],
};
test("删牌保护覆盖永恒、不可删除标记、知识库、例外记录以及多选界面", () => {
  const deck = [
    greed,
    { id: "TEST", instanceId: "t", keywords: ["永恒"] },
    { id: "OTHER", instanceId: "o", removable: false },
    { id: "BAD_LUCK", instanceId: "b" },
    strike,
  ];
  const result = removal.plan(
    { player: { deck } },
    {
      records: deck
        .slice(0, 4)
        .map((c) => ({ ...c, pending: true, reason: "旧记录" })),
    },
  );
  assert.deepEqual(
    result.targets.map((t) => t.id),
    [strike.id],
  );
  assert.equal(result.exceptions.length, 0);
  const raw = {
    player: { deck },
    overlay: {
      type: "card_selection",
      promptKey: "TO_REMOVE",
      maxSelect: 2,
      cards: deck.map(({ instanceId, id }) => ({ instanceId, id })),
    },
    available_commands: deck.map((c, cardIndex) => ({
      type: "select_card",
      cardIndex,
    })),
  };
  assert.deepEqual(
    normalize(raw).actions.map((a) => a.cmd.cardIndex),
    [4],
  );
  const invalid = submit("a0");
  invalid.decision.reason = "优先移除贪婪";
  assert.throws(() => validate(invalid, state, new Map()), /不可删除/);
  invalid.decision.reason = "贪婪不可删除，优先删除打击";
  assert.equal(validate(invalid, state, new Map()).pick.id, "a0");
});
test("模型收到的异常删牌候选不含永恒卡，仍保留完整卡组战力", async (t) => {
  gate.enable();
  t.after(() => gate.disable());
  const {
    Assessment,
    analyze,
  } = require("../backend/src/agents/deck/assessment");
  const data = await analyze(state);
  let body;
  await new Assessment().review(
    state,
    { tracking: { records: [{ ...greed, pending: true }] } },
    {
      complete(messages) {
        body = JSON.parse(messages[1].content);
        return {};
      },
    },
    data,
  );
  assert.equal(body.metrics.size, 2);
  assert.deepEqual(body.removalCandidates, []);
  assert.equal(body.context.protectedCards[0].id, "GREED");
});
test("安全清理代码围栏和尾逗号，保留字符串逗号，拒绝截断", () => {
  const log = {};
  const raw = '\u0060\u0060\u0060json\n{"a":",]",}\n\u0060\u0060\u0060';
  assert.equal(parse({ message: { content: raw } }, log).a, ",]");
  assert.equal(log.rawContent, raw);
  assert.ok(log.parseError);
  assert.throws(
    () => parse({ message: { content: "{}" }, finish_reason: "length" }, {}),
    /截断/,
  );
});
test("原始响应失败留档、一次重试与合计计费", async (t) => {
  const db = new DatabaseSync(":memory:");
  const trace = new TraceService(db);
  const key = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test";
  gate.enable();
  t.after(() => {
    db.close();
    gate.disable();
    if (key === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = key;
  });
  let count = 0;
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: ++count === 1 ? "{bad" : '{"id":"a0"}',
            reasoning_content: "hidden",
          },
        },
      ],
      usage: { total_tokens: 12 },
    }),
  }));
  const result = await trace.run(
    {},
    () => false,
    async () => {
      const a = await span("模型", {}, () => new Provider().complete([]));
      assert.equal(a.usage.total_tokens, 24);
      return 1;
    },
  );
  assert.equal(result, 1);
  const rows = trace.get(trace.list()[0].id).requests;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].rawContent, "{bad");
  assert.equal(rows[0].finishReason, "stop");
  assert.ok(rows[0].parseError);
  assert.equal(rows[1].retryCount, 1);
  assert.equal(rows[1].usage.total_tokens, 12);
  assert.ok(!JSON.stringify(rows).includes("hidden"));
});
test("地图缓存同章节使用现场坐标，换章清空", () => {
  const Memory = require("../backend/src/memory/act-map");
  const memory = new Memory();
  const coord = { row: 1, col: 2 };
  memory.observe({
    act: 1,
    floor: 1,
    actMap: { nodes: [{ coord }], currentCoord: { row: 0, col: 0 } },
  });
  const next = { act: 1, floor: 2, scene: "shop", currentCoord: coord };
  memory.observe(next);
  assert.ok(next.actMap.cached);
  assert.deepEqual(next.actMap.currentCoord, coord);
  const unknown = { act: 1, floor: 3, scene: "shop" };
  memory.observe(unknown);
  assert.equal(unknown.actMap, undefined);
  const changed = { act: 2, floor: 3, scene: "shop", currentCoord: coord };
  memory.observe(changed);
  assert.equal(changed.actMap, undefined);
});
test("非地图过期编号不丢弃有效动作，战略记忆只传坐标", async () => {
  const prior = { ...submit("a0", "r4"), act: 1, routePath: ["1:5", "2:4"] };
  const result = await plan(
    { ...state, act: 1, player: {} },
    { activePlan: prior },
    new Policy({
      complete(messages) {
        const input = JSON.parse(messages[1].content);
        assert.equal(input.strategy.plan.strategy.route.routeId, null);
        return submit("a0", "r4");
      },
    }),
    {},
  );
  assert.equal(result.pick.id, "a0");
  assert.equal(result.planning.profile.strategy.route.routeId, null);
  assert.deepEqual(result.planning.profile.routePath, prior.routePath);
});
test("地图编号不匹配时反馈修正，避免回退", async () => {
  let calls = 0;
  const result = await plan(
    {
      ...state,
      agent: "Map",
      scene: "map",
      player: {},
      actMap: { nodes: [{}] },
    },
    {},
    new Policy({
      complete(messages) {
        const input = JSON.parse(messages[1].content);
        if (++calls === 1) return submit("a0", "r4");
        const fix = input.observations.at(-1);
        assert.equal(fix.tool, "validateDecision");
        return submit("a0", fix.result.routes[0].routeId);
      },
    }),
    {
      Deck: { powerProfile: () => ({ overall: 1 }) },
      Map: { analyze: () => ({ routes: [{ actionId: "a0", path: ["1:2"] }] }) },
    },
  );
  assert.equal(calls, 2);
  assert.deepEqual(result.planning.selected.path, ["1:2"]);
});
test("商店降级只保留再次通过最新约束的专家候选", () => {
  const recover = require("../backend/src/agents/shop/recover");
  const s = normalize({
    player: { gold: 100 },
    context: "shop",
    shop: { items: [{ name: "药箱", cost: 60, type: "relic" }] },
    available_commands: [{ type: "shop_buy", itemIndex: 0 }],
  });
  const reports = {
    Shop: {
      data: {
        rounds: [
          {
            plans: [
              { ids: ["a0"], specialist: true, benefit: "补强", risk: "费用" },
            ],
          },
        ],
        activeRequest: { reserve: 30 },
      },
    },
  };
  assert.equal(recover(s, reports).advisoryOnly, true);
  reports.Shop.data.activeRequest.reserve = 50;
  assert.equal(recover(s, reports), null);
});
test("商店模型即使提出删除永恒诅咒，也不会进入可用方案", async (t) => {
  gate.enable();
  t.after(() => gate.disable());
  const s = normalize({
    context: "shop",
    player: { deck: [greed, strike], gold: 120 },
    shop: { items: [{ type: "card_removal", cost: 75, name: "删牌" }] },
    available_commands: [{ type: "shop_buy", itemIndex: 0 }],
  });
  const reports = { Deck: { data: { removal: removal.plan(s) } } };
  const consult = require("../backend/src/agents/shop/consultation")(
    s,
    {},
    reports,
    {
      complete(messages) {
        const input = JSON.parse(messages[1].content);
        assert.equal(input.removal.id, strike.id);
        assert.equal(input.protectedCards[0].id, "GREED");
        return {
          shopReview: {
            summary: "删除贪婪",
            plans: [{ ids: ["a0"], benefit: "删除贪婪", risk: "代价高" }],
          },
        };
      },
    },
  );
  const result = await consult(
    {},
    { deadline: Date.now() + 5000, usage: { total_tokens: 0 } },
  );
  assert.ok(result.rejected.length);
  assert.ok(!JSON.stringify(result).includes("贪婪"));
});
