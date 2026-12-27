const test = require("node:test");
const assert = require("node:assert/strict");
const { compare } = require("../backend/src/evaluation/cards");
const marginal = require("../backend/src/evaluation/cards/marginal");
function frame(deck, cards) {
  return {
    scene: "card_selection",
    player: { deck },
    data: { isCardReward: true, cards },
    actions: [
      ...cards.map((_, i) => ({
        id: "a" + i,
        cmd: { type: "select_card", cardIndex: i },
      })),
      { id: "pass", cmd: { type: "skip" } },
    ],
  };
}
test("临时卡组相互独立，保留跳过和双重对照，强化基础牌参与构筑基准", () => {
  const s = frame(
    [
      { id: "STRIKE_SILENT" },
      { id: "STRIKE_SILENT", upgradeLevel: 1 },
      { id: "STRIKE_SILENT", enchantmentId: "TEST" },
    ],
    [{ id: "BLADE_DANCE" }, { id: "BACKFLIP" }],
  );
  const copy = structuredClone(s);
  const result = compare(s);
  assert.deepEqual(s, copy);
  assert.deepEqual(
    result.rows.map((r) => r.after.size),
    [4, 4, 3],
  );
  const quality =
    result.construction.rows[0].relativeQuality["damage:AnyEnemy/energy"];
  assert.equal(quality.all.n, 3);
  assert.equal(quality.built.n, 2);
  assert.equal(quality.value, 12);
  assert.equal(
    result.construction.rows[1].relativeQuality["draw/energy"].all,
    null,
  );
});
test("按无放回五张计算费用压力，区别三费与四费，X费不虚构费用", () => {
  const engine = marginal(
    [0, 0, 1, 1, 2].map((cost) => ({ cost, effects: {} })),
  );
  assert.deepEqual(engine.baseline, {
    oneCopy: 1,
    over3: 1,
    over4: 0,
    unknown: 0,
  });
  const { entryCost } = engine.evaluate({
    cost: 1,
    type: "Power",
    effects: {},
  });
  assert.equal(entryCost.after.over4, 0.33333);
  assert.equal(entryCost.change.oneCopy, -0.16667);
  assert.equal(entryCost.setupEnergy, 1);
  assert.equal(
    engine.evaluate({ cost: "X", effects: {} }).entryCost.after.unknown,
    1,
  );
});
test("零费和付费分开，条件多段不按固定伤害计算", () => {
  const s = frame(
    [{ id: "STRIKE_SILENT" }],
    [
      { id: "SHIV" },
      { id: "FLECHETTES" },
      {
        id: "RICOCHET",
        cost: 2,
        targetType: "RandomEnemy",
        description: "奇巧。\n随机对敌人造成3点伤害4次。",
      },
    ],
  );
  const [free, conditional, multi] = compare(s).construction.rows;
  assert.equal(free.relativeQuality["damage:AnyEnemy/free"].all, null);
  assert.deepEqual(conditional.relativeQuality, {});
  assert.equal(multi.relativeQuality["damage:RandomEnemy/energy"].value, 6);
});
