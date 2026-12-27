const test = require("node:test");
const assert = require("node:assert/strict");
const Memory = require("../backend/src/memory/situation-memory");
const summary = require("../backend/src/agents/situation/summary");
const observe = (m, deck = [], relics = [], hp = 70) =>
  m.observe({
    act: 1,
    floor: 3,
    scene: "map",
    player: { deck, relics, hp, maxHp: 70 },
  }).channels;
function review(m, channels, categories = ["HEALTH"]) {
  m.remember({
    notificationRevisions: {
      DECK: channels.DECK.revision,
      RELIC: channels.RELIC.revision,
    },
    profile: {
      situationReview: {
        categories,
        reason: "测试",
        action: "KEEP",
        strategyChanged: false,
        acceptedRisks: [],
        reviewConditions: [],
      },
    },
  });
}
test("区分删基础、升级附魔、普通补牌及核心变化", () => {
  const m = new Memory();
  observe(m, ["STRIKE_SILENT", "BACKFLIP"]);
  let c = observe(m, ["BACKFLIP"]);
  assert.equal(c.DECK.priority, 0.05);
  review(m, c);
  c = observe(m, [{ id: "BACKFLIP", enchantmentId: "NIMBLE" }]);
  assert.equal(c.DECK.priority, 0.1);
  review(m, c);
  c = observe(m, [
    { id: "BACKFLIP", enchantmentId: "NIMBLE", upgradeLevel: 1 },
  ]);
  assert.equal(c.DECK.priority, 0.1);
  review(m, c);
  assert.equal(observe(m, ["BACKFLIP", "BACKFLIP"]).DECK.priority, 0.15);
  assert.equal(observe(m, ["NOXIOUS_FUMES"]).DECK.priority, 0.65);
  assert.equal(observe(m, ["AFTERIMAGE"]).DECK.priority, 0.85);
});
test("用现有依赖表判断中毒组件补齐和失去最后一个来源", () => {
  const m = new Memory();
  observe(m, ["ACCELERANT"]);
  let c = observe(m, ["ACCELERANT", "SNAKEBITE"]);
  assert.equal(c.DECK.priority, 0.65);
  review(m, c);
  c = observe(m, ["ACCELERANT", "SNAKEBITE", "DEADLY_POISON"]);
  assert.equal(c.DECK.priority, 0.35);
  review(m, c);
  assert.equal(observe(m, ["ACCELERANT"]).DECK.priority, 0.65);
});
test("跨轮累计小变化，达到阈值确认后重置，保留风险和原始复核类别", () => {
  const m = new Memory();
  observe(m);
  for (let i = 1; i <= 4; i++) {
    const c = observe(m, Array(i).fill("BACKFLIP"), [], 30);
    assert.equal(c.DECK.priority, i === 3 ? 0.5 : 0.15);
    review(m, c, ["RELIC"]);
    assert.equal(m.snapshot().channels.DECK.priority, 0);
    assert.equal(m.snapshot().channels.HEALTH.priority, 0.95);
    assert.deepEqual(m.reviews.at(-1).categories, ["RELIC"]);
    assert.deepEqual(m.reviews.at(-1).acknowledged, ["DECK"]);
  }
});
test("未提交、缺失复核或过期结果不清理新提醒，遗物保持在玩家状态", () => {
  const m = new Memory();
  observe(m);
  const c = observe(m, [], ["JUZU_BRACELET"]);
  assert.equal(c.RELIC.priority, 0.65);
  m.remember({});
  m.remember({ profile: {} });
  assert.equal(m.snapshot().channels.RELIC.priority, 0.65);
  const latest = observe(m, [], ["JUZU_BRACELET", "BIG_MUSHROOM"]);
  review(m, c, ["HEALTH", "RELIC"]);
  assert.equal(m.snapshot().channels.RELIC.priority, 0.9);
  review(m, latest);
  assert.equal(summary(m.snapshot()).channels.RELIC, undefined);
  assert.deepEqual(m.values.RELIC, ["BIG_MUSHROOM", "JUZU_BRACELET"]);
});
test("同牌重排不触发累计，明确复核后重新累计", () => {
  const m = new Memory();
  observe(m, ["STRIKE_SILENT", "DEFEND_SILENT"]);
  const base = ["DEFEND_SILENT", "STRIKE_SILENT"];
  assert.equal(observe(m, base).DECK.priority, 0);
  const first = observe(m, [...base, "BACKFLIP", "BACKFLIP"]);
  review(m, first, ["DECK"]);
  assert.equal(
    observe(m, [...base, "BACKFLIP", "BACKFLIP", "BACKFLIP"]).DECK.priority,
    0.15,
  );
});
test("配置中的牌和遗物必须存在于当前知识库", () => {
  const cfg = require("../backend/src/evaluation/parameters/change-weights.json");
  const cards = new Set(
    require("../backend/data/knowledge/cards.json").map((x) => x.id),
  );
  const relics = new Set(
    require("../backend/data/knowledge/relics.json").map((x) => x.id),
  );
  for (const id of Object.values(cfg.deck).filter(Array.isArray).flat())
    assert.ok(cards.has(id), id);
  for (const id of Object.values(cfg.relic).filter(Array.isArray).flat())
    assert.ok(relics.has(id), id);
});
