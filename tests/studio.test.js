const test = require("node:test"),
  assert = require("node:assert/strict");
process.env.DB = ":memory:";
process.env.PORT = "0";
const createApp = require("../backend/src/main");
const validate = require("../backend/src/executor/validator");
const normalize = require("../backend/src/core/normalize");
const fixtures = require("../backend/src/bridge/fixtures");
test("拒绝失效状态与伪造动作", () => {
  const raw = fixtures[0],
    action = normalize(raw).actions[0];
  const snapshot = { raw, decision: { pick: action } };
  assert.deepEqual(validate(snapshot, raw), action.cmd);
  assert.throws(() => validate(snapshot, { ...raw, context: "shop" }));
  action.cmd.type = "bad";
  assert.throws(() => validate(snapshot, raw));
});
test("完整调度、暂停、单步与回放隔离", async (t) => {
  const app = await createApp();
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const url = (await app.getUrl()) + "/api";
  const get = () => fetch(url).then((r) => r.json());
  const post = async (op, id, status = 200) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op, id }),
    });
    assert.equal(response.status, status, await response.text());
  };
  for (const name of [
    "Combat",
    "Reward",
    "Deck",
    "Map",
    "Rest",
    "Event",
    "Shop",
  ]) {
    const { x } = await get();
    assert.equal(x.state.agent, name);
    await post("step", x.id);
  }
  assert.equal((await get()).mode, "暂停");
  await post("replay", 1);
  assert.ok((await get()).x.replay);
  await post("start", (await get()).x.id, 400);
  await post("step", (await get()).x.id, 400);
  await post("mock");
  await post("start", (await get()).x.id);
  assert.equal((await get()).mode, "自动");
  await post("pause");
  await post("step", (await get()).x.id, 400);
});
test("策略替换与非法输出", async () => {
  const Agent = require("../backend/src/agents/combat/combat.agent");
  const agent = new Agent(),
    state = normalize(fixtures[0]);
  const choose = ({ legalActions }) => ({
    id: legalActions[0].id,
    reason: "test",
  });
  assert.equal((await agent.decide(state, {}, { choose })).pick.id, "a0");
  await assert.rejects(
    agent.decide(state, {}, { choose: () => ({ id: "invalid" }) }),
  );
});

test("低血量与最近战斗反馈影响策略", () => {
  const Strategy = require("../backend/src/agents/strategy/strategy.agent");
  const agent = new Strategy();
  const before = agent.observe({
    scene: "combat",
    player: { hp: 80, maxHp: 80 },
  });
  assert.equal(before.safe, false);
  const after = agent.observe({
    scene: "rewards",
    player: { hp: 60, maxHp: 80 },
  });
  assert.equal(after.report.loss, 20);
  assert.equal(after.safe, true);
  agent.reset();
  assert.equal(
    agent.observe({ scene: "map", player: { hp: 60, maxHp: 80 } }).safe,
    false,
  );
});
test("保留旧版 SQLite 快照结构", async () => {
  const Store = require("../backend/src/snapshot/snapshot.repository");
  const store = new Store();
  try {
    const id = store.save({
      raw: fixtures[0],
      state: normalize(fixtures[0]),
      context: { goal: "legacy" },
    });
    assert.equal(store.get(id).context.goal, "legacy");
    assert.equal(store.list()[0].scene, "combat");
  } finally {
    store.onModuleDestroy();
  }
});
test("React 工作台可渲染", () => {
  const code = require("esbuild").buildSync({
    entryPoints: ["frontend/src/pages/Dashboard.jsx"],
    bundle: true,
    platform: "node",
    packages: "external",
    write: false,
  }).outputFiles[0].text;
  const entry = { exports: {} };
  new Function("module", "require", code)(entry, require);
  const html = require("react-dom/server").renderToString(
    require("react").createElement(entry.exports.default),
  );
  assert.match(html, /决策日志/);
  assert.match(html, /历史记录/);
});

test("游戏内面板心跳、反馈、只读保护及掉线", async (t) => {
  const app = await createApp();
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const url = (await app.getUrl()) + "/api";
  const post = (route, body) =>
    fetch(url + route, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const frame = { ...fixtures[0], act: 1, floor: 3 };
  await post("/panel", frame);
  assert.equal((await post("", { op: "panel", policy: "rule" })).status, 200);
  assert.match(await (await post("/panel", frame)).text(), /战斗中，仅观察/);
  const data = await (await fetch(url)).json();
  assert.equal(data.panel.floor, 3);
  assert.equal((await post("", { op: "step", id: data.x.id })).status, 400);
  const bridge = app.get(require("../backend/src/bridge/bridge.service"));
  bridge.panel.lastSeen -= 6000;
  assert.equal(bridge.panel.online, false);
});

test("调试开关阻断请求，开启与刷新不产生调用，关闭中断在途请求", async (t) => {
  const app = await createApp();
  await app.init();
  const session = app.get(
    require("../backend/src/orchestrator/session.service"),
  );
  const gate = require("../backend/src/providers/model-gate");
  const Provider = require("../backend/src/providers/openai.provider");
  const old = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test";
  t.after(async () => {
    gate.disable();
    if (old === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = old;
    await app.close();
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: { content: JSON.stringify({ id: "a0", reason: "fake" }) },
          },
        ],
      }),
    };
  });
  assert.equal(session.status().modelEnabled, false);
  await assert.rejects(new Provider().complete([]));
  await assert.rejects(session.command({ op: "analyze", policy: "llm" }));
  await session.command({ op: "modelOn" });
  session.status();
  session.status();
  assert.equal(calls, 0);
  await session.command({ op: "analyze", policy: "llm" });
  session.status();
  assert.equal(calls, 0);
  session.bridge.current.i = fixtures.findIndex((f) => f.context === "event");
  await session.command({ op: "analyze", policy: "llm" });
  assert.ok(calls > 0);
  const beforeOff = calls;
  const signal = gate.signal();
  await session.command({ op: "modelOff" });
  assert.ok(signal.aborted);
  assert.equal(session.status().policy, "rule");
  await session.command({ op: "analyze" });
  assert.equal(calls, beforeOff);
});
test("Deep Agents 四份报告、组合、缺图降级、单次战略合成和非法结果", async (t) => {
  const app = await createApp();
  t.after(() => app.close());
  await app.init();
  const planner = app.get(require("../backend/src/coordination/planner"));
  const event = app.get(require("../backend/src/agents/event/event.agent"));
  const state = normalize(fixtures.find((f) => f.context === "event"));
  const context = { goal: "保血" };
  const first = await planner.decide(event, state, context, { name: "rule" });
  assert.equal(first.planning.tentative, true);
  assert.equal(Object.keys(first.planning.reports).length, 4);
  state.map = { availableNodes: [{ type: "Shop" }, { type: "Elite" }] };
  let calls = 0;
  const result = await planner.decide(event, state, context, {
    name: "llm",
    plan: async ({ invoke, strategy }) => {
      assert.equal(strategy.plan, null);
      const map = await invoke({ tool: "routes" });
      calls++;
      return require("./strategy.fixture")(
        state.actions[0].id,
        map.routes[1].routeId,
      );
    },
  });
  assert.equal(calls, 1);
  assert.equal(result.planning.selected.route, "Elite");
  assert.deepEqual(Object.keys(result.planning.reports), ["Event", "Map"]);
  assert.equal(result.planning.profile.version, 1);
  assert.equal(result.pick.id, result.planning.selected.actionId);
  await assert.rejects(
    planner.decide(event, state, context, {
      name: "llm",
      plan: () => require("./strategy.fixture")("invalid"),
    }),
  );
});
test("开局事件提前读取地图且地图动作按索引匹配", () => {
  const analyze = require("../backend/src/agents/map/graph");
  const start = { row: 0, col: 1 },
    shop = { row: 1, col: 2 },
    elite = { row: 1, col: 0 },
    boss = { row: 2, col: 1 };
  const actMap = {
    currentCoord: start,
    startCoords: [elite, shop],
    bossCoord: boss,
    nodes: [
      { coord: start, children: [elite, shop] },
      { coord: shop, type: "Shop", children: [boss] },
      { coord: elite, type: "Elite", children: [boss] },
      { coord: boss, type: "Boss" },
    ],
  };
  const result = analyze({ actMap, agent: "Event", actions: [] });
  assert.equal(result.count, 2);
  assert.equal(result.routes[1].firstShop, 1);
  const map = analyze({
    actMap,
    agent: "Map",
    map: { availableNodes: [{ coord: shop }] },
    actions: [{ id: "a0", cmd: { index: 0 } }],
  });
  assert.equal(map.routes[0].actionId, "a0");
  assert.equal(map.count, 1);
  assert.equal(analyze({ agent: "Event" }), null);
});
