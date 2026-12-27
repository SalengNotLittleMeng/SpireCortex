const test = require("node:test");
const assert = require("node:assert/strict");
const Strategy = require("../backend/src/agents/strategy/strategy.agent");
const { validate } = require("../backend/src/agents/strategy/contract");
const submit = require("./strategy.fixture");
const normalize = require("../backend/src/core/normalize");
const fixtures = require("../backend/src/bridge/fixtures");
const stateFor = (name) => normalize(fixtures.find((x) => x.context === name));
process.env.DB = ":memory:";
process.env.PORT = "0";

test("首次无战略、跨场景复核、降级不覆盖和新局清空", async (t) => {
  const app = await require("../backend/src/main")();
  await app.init();
  const session = app.get(
    require("../backend/src/orchestrator/session.service"),
  );
  const original = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test";
  t.after(async () => {
    await session.command({ op: "modelOff" });
    if (original === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = original;
    await app.close();
  });
  let current = "event";
  t.mock.method(session.bridge, "read", async () =>
    fixtures.find((x) => x.context === current),
  );
  let turn = 0;
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, request) => {
    const input = JSON.parse(JSON.parse(request.body).messages[1].content);
    if (input.shop) {
      const shopReview = {
        summary: "按当前战略检查商店",
        plans: [{ ids: ["a0"], benefit: "近期补偿", risk: "仅一次" }],
      };
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ shopReview }) } }],
        }),
      };
    }
    requests.push(input);
    const answer = submit("a0");
    if (turn === 0)
      answer.situationReview = {
        action: "KEEP",
        categories: ["HEALTH"],
        reason: "核实当前生命",
        strategyChanged: false,
      };
    if (++turn === 2)
      answer.monitoring.hypotheses[0] = {
        claim: "可在商店补强",
        status: "CONFIRMED",
        evidence: "看到了可购买的遗物",
      };
    if (turn === 3) answer.decision.actionId = "illegal";
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify(answer) } }],
      }),
    };
  });
  await session.command({ op: "modelOn" });
  const run = () => session.command({ op: "analyze", policy: "llm" });
  await run();
  assert.equal(requests[0].strategy.plan, null);
  assert.equal(requests[0].strategy.version, 0);
  assert.equal(requests[0].actions[0].score, undefined);
  assert.equal(session.snapshot.decision.pick.id, "a0");
  assert.equal(
    session.snapshot.decision.planning.reports.Event.data.options.length,
    2,
  );
  assert.equal(requests[0].strategy.event.options[0].id, "a0");
  current = "shop";
  await run();
  assert.equal(
    requests[1].strategy.situation.reviews[0].reason,
    "核实当前生命",
  );
  assert.equal(requests[1].observations[0].result.plans[0].remaining, 87);
  assert.equal(requests[1].strategy.plan.strategy.resources.goldReserve, 123);
  assert.equal(
    requests[1].strategy.plan.monitoring.hypotheses[0].status,
    "PENDING",
  );
  const plan = session.strategy.activePlan;
  assert.equal(plan.version, 2);
  assert.equal(plan.monitoring.hypotheses[0].status, "CONFIRMED");
  assert.deepEqual(
    session.store.get(session.snapshot.id).decision.planning.profile,
    plan,
  );
  await run();
  assert.equal(session.snapshot.decision.policy, "rule");
  assert.deepEqual(session.strategy.activePlan, plan);
  assert.equal(session.strategy.situation.reviews.length, 1);
  session.strategy.reset();
  assert.equal(session.strategy.activePlan, null);
  assert.equal(session.strategy.situation.reviews.length, 0);
});
test("拒绝未查询、动作冲突和缺少监控条件的战略", () => {
  const state = stateFor("map");
  const routes = new Map([["r1", { actionId: "a1" }]]);
  assert.throws(() => validate(submit("a0", "r1"), state, routes));
  assert.throws(() => validate(submit("a0", "r2"), state, routes));
  const plan = submit("a1", "r1");
  plan.monitoring.reviewConditions = [];
  assert.throws(() => validate(plan, state, routes));
  const memory = new Strategy().observe(state, "llm");
  assert.equal(memory.safe, undefined);
  assert.equal(memory.goal, undefined);
  assert.equal(memory.reserve, undefined);
});
