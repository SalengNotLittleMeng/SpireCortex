const test = require("node:test");
const assert = require("node:assert/strict");
process.env.DB = ":memory:";
process.env.PORT = "0";
const createApp = require("../backend/src/main");
const Session = require("../backend/src/orchestrator/session.service");
const normalize = require("../backend/src/core/normalize");
const { TraceService, span } = require("../backend/src/tracing/trace.service");
const { DatabaseSync } = require("node:sqlite");
test("多轮工具调用、脱敏、缓存、错误回退及历史隔离", async (t) => {
  const app = await createApp();
  await app.init();
  t.after(() => app.close());
  const session = app.get(Session);
  const planner = session.agents.planner;
  const state = normalize(
    require("../backend/src/bridge/fixtures").find(
      (x) => x.context === "event",
    ),
  );
  const context = session.strategy.observe(state);
  let rounds = 0;
  const provider = {
    complete(messages) {
      const prompt = JSON.parse(messages[1].content);
      assert.equal(prompt.strategy.plan, null);
      assert.equal(prompt.strategy.version, 0);
      assert.equal(prompt.scenarios, undefined);
      assert.equal(prompt.strategy.safe, undefined);
      if (++rounds === 1)
        return {
          calls: [{ tool: "deck" }, { tool: "deck" }],
          usage: { total_tokens: 16 },
        };
      assert.equal(prompt.observations.length, 2);
      return {
        ...require("./strategy.fixture")(prompt.actions[0].id),
        reason: "有效",
        usage: { total_tokens: 12 },
      };
    },
  };
  const Policy = require("../backend/src/policies/llm.policy");
  const decide = () =>
    planner.decide(
      session.agents.agents.Event,
      state,
      context,
      new Policy(provider),
    );
  await session.trace.run(
    {},
    () => false,
    async () => {
      const result = await decide();
      assert.equal(result.usage.total_tokens, 28);
      return 1;
    },
  );
  const log = session.trace.get(session.trace.list()[0].id);
  assert.equal(log.events.filter((e) => e.name === "模型").length, 2);
  assert.equal(
    log.events.filter((e) => e.name === "deck")[1].input.cached,
    true,
  );
  assert.ok(
    !log.events.some((e) => ["Map", "Batch", "Candidates"].includes(e.name)),
  );
  assert.ok(log.events.some((e) => e.name === "Deck"));
  provider.complete = () => ({ calls: [{ tool: "execute" }] });
  assert.equal((await decide()).policy, "rule");
  const snapshot = structuredClone(state);
  require("../backend/src/coordination/tool-registry").simulate(state, {
    gold: 1000,
  });
  assert.deepEqual(snapshot, state);
});
test("调试断点、取消过期局面与敏感字段过滤", async () => {
  const db = new DatabaseSync(":memory:");
  const trace = new TraceService(db);
  trace.control("step");
  let stale = false;
  const task = trace.run(
    {},
    () => stale,
    () => span("模拟", { apiKey: "private" }, () => 1),
  );
  assert.equal(trace.active.waiting, "模拟");
  stale = true;
  trace.control("run");
  await assert.rejects(task);
  const log = trace.get(trace.list()[0].id);
  assert.equal(log.status, "已取消");
  assert.deepEqual(log.events[0].input, {});
  db.close();
});
test("SSE 与历史只读接口不触发重新推理", async (t) => {
  const app = await createApp();
  await app.listen(0, "127.0.0.1");
  t.after(() => app.close());
  const url = (await app.getUrl()) + "/api";
  const stream = await fetch(url + "/events");
  const reader = stream.body.getReader();
  const session = app.get(Session);
  await session.command({ op: "analyze" });
  const chunk = await reader.read();
  assert.equal(chunk.done, false);
  await reader.cancel();
  const rows = await (await fetch(url + "/traces")).json();
  assert.equal(rows.length, 2);
  const a = await (await fetch(url + "/traces/" + rows[0].id)).json();
  assert.equal(a.events.at(-1).name, "Decision");
  assert.equal(session.trace.list().length, 2);
});
