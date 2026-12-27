const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const {
  TraceService,
  span,
  recordRequest,
} = require("../backend/src/tracing/trace.service");
const react = require("../backend/src/coordination/react-engine");
const limits = require("../backend/src/evaluation/parameters/strategy");
test("超过原商店 2 万预算后继续复核，接近上限保留战略提交", async () => {
  const rounds = [],
    tools = [];
  const result = await react(
    {
      state: {
        scene: "shop",
        data: { items: [{}] },
        player: {},
        actions: [{ cmd: { type: "shop_buy" } }],
      },
      strategy: {},
      deckUsage: { total_tokens: 6000 },
      invoke(call, parent, budget) {
        tools.push(call.tool);
        budget.usage.total_tokens += tools.length === 1 ? 7000 : 9000;
        return { plans: [] };
      },
    },
    {
      complete(messages) {
        const ctx = JSON.parse(messages[1].content);
        rounds.push(ctx);
        if (ctx.last)
          return {
            decision: { actionId: "a0" },
            usage: { total_tokens: 9000 },
          };
        return {
          calls: [{ tool: "analyzeShop", args: {} }],
          usage: { total_tokens: 11039 },
        };
      },
    },
  );
  assert.equal(rounds[1].last, false);
  assert.equal(rounds.at(-1).last, true);
  assert.ok(rounds.length < limits.rounds);
  assert.ok(
    result.usage.total_tokens > 20000 &&
      result.usage.total_tokens <= limits.tokens,
  );
  assert.equal(tools.length, rounds.length);
});
test("达到预留区直接要求完整决策", async () => {
  await react(
    {
      state: { scene: "map", player: {}, actions: [{ id: "a0" }] },
      strategy: {},
      deckUsage: { total_tokens: 76000 },
    },
    {
      complete(messages) {
        assert.equal(JSON.parse(messages[1].content).last, true);
        assert.match(messages[0].content, /停止调用工具/);
        return { decision: { actionId: "a0" } };
      },
    },
  );
});
test("跨服务实例分页读取运行日志、完整请求、失败及取消记录", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const trace = new TraceService(db);
  for (let i = 0; i < 105; i++) {
    trace.log("消息" + i);
    await trace.run(
      { scene: "shop" },
      () => false,
      () => i,
    );
  }
  await assert.rejects(
    trace.run(
      {},
      () => false,
      () =>
        span("商店", {}, () =>
          recordRequest(
            [
              {
                role: "user",
                content: JSON.stringify({ apiKey: "private", hp: 40 }),
              },
            ],
            "test",
            async (report) => {
              report({ total_tokens: 400 });
              throw Error("失败");
            },
          ),
        ),
    ),
  );
  const restored = new TraceService(db);
  assert.equal(restored.logs().length, 100);
  assert.equal(restored.logs(restored.logs().at(-1).id).length, 5);
  const earlier = restored.list(restored.list().at(-1).cursor);
  assert.equal(earlier.length, 6);
  assert.equal(earlier.at(-1).status, "已取消");
  const failed = restored.get(restored.list()[0].id);
  assert.equal(failed.status, "失败");
  assert.equal(failed.requests[0].usage.total_tokens, 400);
  assert.deepEqual(failed.requests[0].messages[0].content, { hp: 40 });
  assert.equal(failed.requests[0].agent, "商店");
});
test("保存进行中的步骤并在重启后标为中断", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const trace = new TraceService(db);
  await trace.run(
    {},
    () => false,
    async () =>
      span("进行中", {}, () => {
        const copy = new DatabaseSync(":memory:");
        try {
          const row = db.prepare("select * from agent_trace").get();
          new TraceService(copy);
          copy
            .prepare("insert into agent_trace values(?,?,?)")
            .run(row.id, row.summary, row.payload);
          const restored = new TraceService(copy).get(row.id);
          assert.equal(restored.status, "已中断");
          assert.equal(restored.events[0].status, "已中断");
        } finally {
          copy.close();
        }
        return 1;
      }),
  );
});
