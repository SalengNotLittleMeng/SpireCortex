const test = require("node:test");
const assert = require("node:assert/strict");
const Memory = require("../backend/src/memory/situation-memory");
const summary = require("../backend/src/agents/situation/summary");
const { validate } = require("../backend/src/agents/strategy/contract");
const submit = require("./strategy.fixture");
test("known unreachable rest invalidates compensation, missing map does not", () => {
  const m = new Memory();
  m.observe(state(40));
  acknowledge(m, "KEEP", [
    {
      category: "HEALTH",
      untilFloor: 6,
      hpAtOrBelow: 20,
      compensation: "火堆",
      restCoord: "5:2",
    },
  ]);
  assert.ok(m.observe(state(40, 2)).channels.HEALTH.accepted);
  const currentCoord = { row: 3, col: 1 };
  const s = m.observe({
    ...state(40, 3),
    actMap: {
      currentCoord,
      nodes: [
        { coord: currentCoord, children: [] },
        { coord: { row: 5, col: 2 } },
      ],
    },
  });
  assert.ok(s.channels.HEALTH.pending.expired);
});
function state(hp, floor = 1, scene = "map", extra = {}) {
  return {
    act: 1,
    floor,
    scene,
    player: { hp, maxHp: 100, ...extra },
    actions: [{ id: "a0" }],
  };
}
function acknowledge(m, action = "KEEP", acceptedRisks = []) {
  const answer = {
    ...submit("a0"),
    situationReview: {
      action,
      reason: "核对血线",
      categories: ["HEALTH"],
      strategyChanged: action === "REPLAN",
      acceptedRisks,
    },
  };
  m.remember(validate(answer, state(30), new Map()));
}
test("low HP persists through hysteresis while reminders decay and history stays bounded", () => {
  const m = new Memory();
  for (let hp = 35; hp >= 28; hp--) {
    m.observe(state(hp));
    m.observe(state(hp));
    acknowledge(m);
  }
  const s = m.snapshot();
  assert.equal(s.reviews.length, 3);
  const h = s.channels.HEALTH;
  assert.equal(h.history.length, 5);
  assert.ok(h.history.at(-1).priority < h.history[0].priority);
  assert.equal(h.current.tier, 2);
  assert.equal(summary(s).channels.HEALTH.strategyLoss, 7);
  assert.equal(m.observe(state(44)).channels.HEALTH.current.tier, 2);
  assert.equal(m.observe(state(45)).channels.HEALTH.current.tier, 1);
});
test("KEEP never hides cumulative loss and REPLAN resets strategic anchor", () => {
  const m = new Memory();
  m.observe(state(50));
  for (const hp of [45, 40, 35]) {
    m.observe(state(hp));
    acknowledge(m);
  }
  const h = m.observe(state(30)).channels.HEALTH;
  assert.ok(h.priority >= 0.9);
  assert.equal(h.pending.reviewLoss, 5);
  assert.equal(h.pending.strategyLoss, 20);
  acknowledge(m, "REPLAN");
  assert.equal(m.snapshot().channels.HEALTH.strategyBase.hp, 30);
  assert.equal(
    m.observe(state(29)).channels.HEALTH.history.at(-1).major,
    false,
  );
});
test("combat snapshots settle once and replacement drops cancel ordinary losses", () => {
  const m = new Memory();
  const p = { potions: ["BLOCK_POTION"], relics: ["WHITE_BEAST_STATUE"] };
  m.observe(state(95, 1, "combat", p));
  m.observe(state(54, 1, "combat", { potions: [] }));
  m.observe(state(75, 1, "rewards", { potions: [] }));
  const s = m.observe(state(75, 1, "map", p));
  assert.equal(s.channels.HEALTH.history.length, 1);
  assert.equal(s.channels.HEALTH.pending.loss, 20);
  assert.equal(s.channels.POTION.history.length, 0);
  const lost = m.observe(state(75, 2, "map", { ...p, potions: [] }));
  assert.equal(lost.channels.POTION.priority, 0.25);
});
test("fairy loss bypasses supply and reward buffering", () => {
  const m = new Memory();
  m.observe(state(40, 1, "combat", { potions: ["FAIRY_IN_A_BOTTLE"] }));
  assert.equal(
    m.observe(
      state(20, 1, "rewards", { potions: [], relics: ["WHITE_BEAST_STATUE"] }),
    ).channels.POTION.priority,
    1,
  );
});
test("accepted risks expire even with unchanged HP and on route deviation", () => {
  for (const reason of ["deadline", "route", "health", "rest"]) {
    const m = new Memory();
    const at = (row, hp, floor, scene) =>
      m.observe({
        ...state(hp, floor, scene),
        actMap: { currentCoord: { row, col: 0 } },
      });
    at(1, 40, 1);
    m.remember({ selected: { path: ["2:0"] } });
    acknowledge(m, "KEEP", [
      {
        category: "HEALTH",
        compensation: "火堆",
        untilFloor: 4,
        hpAtOrBelow: 30,
      },
    ]);
    assert.ok(at(1, 39, 2).channels.HEALTH.accepted);
    const s = at(
      reason === "route" ? 3 : 2,
      reason === "health" ? 30 : 39,
      reason === "deadline" ? 4 : 3,
      reason === "rest" ? "rest" : "map",
    );
    assert.ok(!s.channels.HEALTH.accepted);
    assert.ok(s.channels.HEALTH.priority >= 0.6);
  }
});
test("legacy replies do not acknowledge risks and contradictory feedback fails validation", () => {
  const m = new Memory();
  m.observe(state(90));
  m.observe(state(50));
  m.remember(validate(submit("a0"), state(50), new Map()));
  assert.ok(m.snapshot().channels.HEALTH.pending);
  assert.throws(() =>
    validate(
      {
        ...submit("a0"),
        situationReview: {
          categories: ["HEALTH"],
          action: "KEEP",
          strategyChanged: true,
          reason: "测试",
        },
      },
      state(50),
      new Map(),
    ),
  );
});
