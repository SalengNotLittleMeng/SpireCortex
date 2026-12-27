const test = require("node:test");
const assert = require("node:assert/strict");
const Session = require("../backend/src/orchestrator/session.service");
const Bridge = require("../backend/src/bridge/bridge.service");
const Strategy = require("../backend/src/agents/strategy/strategy.agent");
const { DatabaseSync } = require("node:sqlite");
function frame(items = ["A", "B", "C"], gold = 200) {
  return {
    act: 1,
    floor: 5,
    context: "shop",
    player: { gold, hp: 40, maxHp: 60, deck: [] },
    shop: {
      isOpen: true,
      items: items.map((id, index) => ({
        id,
        index,
        name: id,
        type: "card",
        cost: 50,
      })),
    },
    available_commands: items
      .map((_, itemIndex) => ({ type: "shop_buy", itemIndex }))
      .concat({ type: "shop_leave" }),
  };
}
async function setup(t) {
  const bridge = new Bridge();
  const store = {
    db: new DatabaseSync(":memory:"),
    list: () => [],
    save: () => 1,
  };
  t.after(() => store.db.close());
  const calls = [];
  const agents = {
    decide(s) {
      calls.push(s);
      return {
        pick: s.actions[0],
        ranked: s.actions,
        policy: "rule",
        reason: "建议第一件",
        ms: 0,
      };
    },
  };
  const session = new Session(bridge, agents, new Strategy(), store, {
    reset() {},
  });
  session.receive(frame());
  await session.command({ op: "panel" });
  return {
    session,
    calls,
    async update(raw) {
      session.receive(raw);
      await session.command({ op: "tick" });
    },
  };
}
test("同价不同商品触发暂停，连续购买、删牌弹窗及闭店浏览不再推理，手动按最新快照恢复一次", async (t) => {
  const { session, calls, update } = await setup(t);
  await update(frame(["A", "C"], 150));
  assert.ok(session.status().shopPause);
  assert.equal(session.snapshot.decision, undefined);
  await update({
    ...frame(),
    overlay: { type: "card_selection", promptKey: "TO_REMOVE" },
  });
  await update({ ...frame(), shop: { isOpen: false, items: [] } });
  await update({ ...frame(), context: "map", shopPreview: true });
  await update(frame(["C"], 100));
  await session.command({ op: "analyze" });
  assert.equal(calls.length, 1);
  assert.equal(session.snapshot.state.player.gold, 100);
  await session.command({ op: "resumeShop" });
  await session.command({ op: "tick" });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].player.gold, 100);
  assert.equal(session.status().shopPause, null);
  await assert.rejects(session.command({ op: "resumeShop" }));
  assert.equal(calls.length, 2);
});
test("遵循建议不暂停，偏离后离店自动恢复", async (t) => {
  const { session, calls, update } = await setup(t);
  await update(frame(["B", "C"], 150));
  assert.equal(session.status().shopPause, null);
  assert.equal(calls.length, 2);
  await update(frame(["B"], 100));
  assert.ok(session.status().shopPause);
  await update({
    ...frame(),
    context: "map",
    available_commands: [
      { type: "select_map_node", index: 0 },
      { type: "select_map_node", index: 1 },
    ],
  });
  assert.equal(session.status().shopPause, null);
  assert.equal(calls.length, 3);
  assert.equal(calls.at(-1).scene, "map");
});
test("自行删牌时在选牌界面就暂停，全局暂停不会因离店而解除", async (t) => {
  const { session, calls, update } = await setup(t);
  await update({
    ...frame(),
    overlay: { type: "card_selection", promptKey: "TO_REMOVE" },
  });
  assert.ok(session.status().shopPause);
  assert.equal(calls.length, 1);
  await session.command({ op: "pause" });
  session.receive({ ...frame(), context: "combat", floor: 6 });
  assert.equal(session.mode, "暂停");
  assert.equal(session.status().shopPause, null);
});
test("推理中途偏离计划，取消旧请求并阻止下一轮", async (t) => {
  const { session, calls } = await setup(t);
  let signal;
  session.agents.decide = async () => {
    signal = session.trace.active.abort.signal;
    session.receive(frame(["A", "C"], 150));
    throw Error("中止");
  };
  await session.command({ op: "analyze" });
  assert.ok(signal.aborted);
  await session.command({ op: "tick" });
  assert.ok(session.shopPause.reason);
  assert.equal(session.status().error, "");
  assert.equal(calls.length, 1);
});

test("模型授权与策略独立，接管不触发当前节点重算", async (t) => {
  const { session, calls } = await setup(t);
  t.after(() => require("../backend/src/providers/model-gate").disable());
  await session.command({ op: "modelOn" });
  assert.equal(session.status().modelStatus.selected, false);
  await session.command({ op: "modelOn", policy: "llm" });
  assert.equal(session.status().modelStatus.selected, true);
  assert.equal(session.status().modelStatus.requesting, false);
  assert.equal(calls.length, 1);
  await session.command({ op: "modelOff" });
  assert.equal(session.status().modelStatus.selected, false);
});
