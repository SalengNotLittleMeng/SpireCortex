const test = require("node:test");
const assert = require("node:assert/strict");
const react = require("../backend/src/coordination/react-engine");
const {
  signals,
  remaining,
  RewardHistory,
} = require("../backend/src/agents/strategy/reward-audit");
const c = (row) => ({ row, col: 0 });
const graph = (n) => ({
  currentCoord: c(0),
  bossCoord: c(n),
  nodes: Array.from({ length: n }, (_, i) => ({
    coord: c(i),
    children: [c(i + 1)],
    type: i === 1 ? "Rest" : "Monster",
  })),
});
const state = {
  act: 3,
  scene: "card_selection",
  agent: "Deck",
  floor: 42,
  player: { hp: 25, deck: [{ name: "打击" }, { name: "打击" }] },
  actions: [
    { id: "a", cmd: { type: "select_card", cardIndex: 0 } },
    { id: "b", cmd: { type: "skip" } },
  ],
  data: { isCardReward: true, cards: [{ id: "X" }] },
  actMap: graph(5),
};
const intent = { purpose: "过渡", role: "输出" };
test("严格门槛与冷却", () => {
  const near = remaining(graph(5)),
    far = remaining(graph(6));
  assert.deepEqual(near.rests, [1, 1]);
  assert.equal(signals(state, {}, intent, far).length, 0);
  assert.equal(signals(state, {}, intent, near).length, 1);
  assert.equal(signals(state, { picks: [true, true] }, intent, null).length, 1);
  assert.equal(
    signals(state, {}, { ...intent, duplicates: ["打击", "不存在"] }, far)
      .length,
    0,
  );
  for (const s of [
    { ...state, act: 2 },
    { ...state, scene: "event" },
    { ...state, data: {} },
  ])
    assert.deepEqual(signals(s, {}, intent, near), []);
  assert.deepEqual(signals(state, {}, { purpose: "成长" }, near), []);
  assert.deepEqual(signals(state, { last: { floor: 39 } }, intent, near), []);
  assert.equal(signals(state, { last: { floor: 38 } }, intent, near).length, 1);
  const last = { floor: 38, role: "输出", hp: 25, steps: 7 };
  assert.deepEqual(
    signals(state, { last, picks: [true, true] }, intent, far),
    [],
  );
  assert.equal(signals(state, { last }, intent, near).length, 1);
});
test("合并命中，只复核一次，改选跳过或无效时回退", async () => {
  for (const id of ["b", "unknown", "a"]) {
    let calls = 0;
    const answer = await react(
      { state, strategy: {}, rewardHistory: { picks: [true, true] } },
      {
        complete: async (messages) => {
          calls++;
          if (calls === 2) assert.match(messages.at(-1).content, /战略复核/);
          return {
            decision: { actionId: calls === 1 ? "a" : id },
            rewardIntent: { ...intent, duplicates: ["打击", "打击"] },
            usage: { total_tokens: 50 },
          };
        },
      },
    );
    assert.equal(calls, 2);
    assert.equal(answer.usage.total_tokens, 100);
    assert.equal(answer.rewardAudit.reasons.length, 3);
    assert.equal(answer.decision.actionId, id === "b" ? "b" : "a");
    assert.equal(!!answer.rewardAudit.id, id !== "b");
  }
});
test("仅确认入组后计入历史，重复观察不重复计数", () => {
  const h = new RewardHistory();
  h.remember({ id: "X", before: 0, transition: true, floor: 42 });
  assert.deepEqual(h.observe(state).picks, []);
  const next = { ...state, player: { deck: [{ id: "X" }] } };
  h.observe(next);
  assert.deepEqual(h.observe(next).picks, [true]);
});
test("模拟模型响应保留选牌意图和生存缺口", async (t) => {
  const Provider = require("../backend/src/providers/openai.provider");
  const gate = require("../backend/src/providers/model-gate");
  const saved = process.env.DEEPSEEK_API_KEY;
  t.after(() => {
    gate.disable();
    if (saved === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = saved;
  });
  const content = JSON.stringify({
    rewardIntent: intent,
    survivalGap: "输出",
    decision: { actionId: "a" },
  });
  t.mock.method(globalThis, "fetch", async () => ({
    ok: true,
    json: async () => ({
      choices: [{ finish_reason: "stop", message: { content } }],
      usage: { total_tokens: 10 },
    }),
  }));
  process.env.DEEPSEEK_API_KEY = "offline";
  gate.enable();
  const result = await new Provider().complete([
    { role: "user", content: "{}" },
  ]);
  assert.deepEqual(result.rewardIntent, intent);
  assert.equal(result.survivalGap, "输出");
});
