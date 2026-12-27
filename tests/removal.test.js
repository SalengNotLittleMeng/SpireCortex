const test = require("node:test");
const assert = require("node:assert/strict");
const Tracker = require("../backend/src/agents/deck/tracker");
const { plan } = require("../backend/src/agents/deck/removal");
const Registry = require("../backend/src/agents/agent.registry");
const card = (id, instanceId = id) => ({ id, instanceId });
const strike = card("STRIKE_SILENT"),
  defend = card("DEFEND_SILENT");
const state = (...deck) => ({
  floor: 1,
  act: 1,
  scene: "event",
  eventId: "E",
  player: { deck },
});
test("positive event matches only configured results, including when forced wildcard also matches", () => {
  const t = new Tracker({
    positiveForcedEvents: [{ eventId: "E", cardIds: ["GOOD"] }],
    forcedEvents: [{ eventId: "E", cardIds: ["*"] }],
  });
  t.observe(state(strike));
  const s = state(strike, card("GOOD"), card("BAD"));
  const tr = t.observe(s);
  assert.deepEqual(
    tr.added.map((r) => r.source),
    ["POSITIVE_EVENT", "FORCED_EVENT"],
  );
  const p = plan(s, tr, {
    exceptions: ["GOOD", "BAD", "STRIKE_SILENT"].map((instanceId) => ({
      instanceId,
      reason: "没有对应产出，持续卡手",
    })),
  });
  assert.deepEqual(
    p.exceptions.map((r) => r.id),
    ["BAD"],
  );
  t.remember(p);
  assert.equal(plan(s, t.observe(s)).recommended.id, "BAD");
  assert.equal(t.observe(state(strike, card("GOOD"))).removed[0].id, "BAD");
});
test("transform, duplicate copies and upgrade", () => {
  const t = new Tracker();
  t.observe({
    ...state(strike, defend),
    data: { screen: "NDeckTransformSelectScreen" },
  });
  const s = state(strike, card(strike.id, "new"));
  assert.equal(t.observe(s).added[0].source, "TRANSFORM");
  s.player.deck[0] = { ...strike, upgradeLevel: 1 };
  assert.deepEqual(t.observe(s).upgraded, [strike.id]);
  assert.equal(plan(s).recommended.instanceId, "new");
});
test("persistent curse, protected cards, preferences", () => {
  const s = state(strike, defend, card("GUILTY"), {
    ...card("DEBT"),
    removable: false,
  });
  assert.equal(plan(s).recommended.id, strike.id);
  assert.equal(
    plan(s, null, { preference: "DEFEND_FIRST", preferenceReason: "缺输出" })
      .recommended.id,
    defend.id,
  );
  assert.equal(
    plan(s, null, { preference: "KEEP_BASICS", preferenceReason: "需要基础牌" })
      .recommended,
    null,
  );
  s.player.deck.push(card("REGRET"));
  assert.equal(plan(s).recommended.id, "REGRET");
});
test("single removal needs exact legal copy and bypasses providers", () => {
  const registry = new Registry(
    { Deck: {} },
    {
      resolve() {
        throw Error("normal planning");
      },
    },
  );
  const s = {
    ...state(strike, defend),
    scene: "card_selection",
    agent: "Deck",
    actions: [{ id: "a1", cmd: { type: "select_card", cardIndex: 4 } }],
    data: {
      promptKey: "TO_REMOVE",
      maxSelect: 1,
      cards: [{ ...defend, index: 4 }],
    },
  };
  assert.equal(registry.decide(s, {}).pick.id, "a1");
  s.data.cards[0].instanceId = "other";
  assert.equal(registry.decide(s, {}), null);
  s.data.promptKey = "TO_UPGRADE";
  assert.throws(() => registry.decide(s, {}), /normal planning/);
});
