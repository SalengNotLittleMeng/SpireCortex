const test = require("node:test");
const assert = require("node:assert/strict");
const { draws, profile } = require("../backend/src/evaluation/cards/draw");
const { metrics } = require("../backend/src/evaluation/cards/metrics");
const { compare } = require("../backend/src/evaluation/cards");
test("首抽叠加先加减再限幅，后续回合不继承", () => {
  const relics = [
    { id: "RING_OF_THE_SNAKE" },
    "BAG_OF_PREPARATION",
    "BIG_MUSHROOM",
    "SNECKO_EYE",
    "PAELS_BLOOD",
  ];
  assert.deepEqual(profile({ relics }).turns, [10, 8, 8, 8]);
  assert.equal(draws({ relics: relics.reverse() }, { held: 2 }), 8);
  assert.equal(draws({ relics: ["RING_OF_THE_SNAKE", "BIG_MUSHROOM"] }), 5);
});
test("周期、前三回合、怀表、小提琴与条件抽牌", () => {
  const player = {
    relics: [
      "RING_OF_THE_DRAKE",
      "PENDULUM",
      "POLLINOUS_CORE",
      "POCKETWATCH",
      "CENTENNIAL_PUZZLE",
    ],
  };
  assert.deepEqual(profile(player).turns, [7, 7, 8, 7]);
  assert.equal(draws(player, { turn: 2, previousPlayed: 3 }), 10);
  assert.equal(draws(player, { turn: 2, previousPlayed: 4 }), 7);
  player.relics.push("FIDDLE");
  assert.equal(profile(player).blocksMidTurnDraw, true);
  assert.equal(profile(player).conditional, undefined);
});
test("精英海螺与蛇戒分别修正普通和精英的费用、密度及启动", () => {
  const player = {
    deck: Array.from({ length: 10 }, (_, i) => ({
      id: i === 0 ? "BLADE_DANCE" : "BACKFLIP",
    })),
    relics: ["RING_OF_THE_SNAKE", "BOOMING_CONCH"],
  };
  const {
    base,
    construction: { skip, rows },
  } = compare({
    player,
    scene: "card_selection",
    data: { isCardReward: true, cards: [{ id: "ACCURACY" }] },
    actions: [
      { id: "a", cmd: { type: "select_card", cardIndex: 0 } },
      { id: "b", cmd: { type: "skip" } },
    ],
  });
  assert.equal(metrics(player).sampleSize, 7);
  assert.equal(base.sampleSize, 7);
  assert.equal(skip.hand.oneCopy, 0.7);
  assert.equal(skip.elite.hand.oneCopy, 0.9);
  assert.equal(skip.startup.小刀.sourceReady, 0.7);
  assert.equal(rows[0].elite.entryCost.after.oneCopy, 0.81818);
  assert.equal(rows[0].elite.startupAfter.小刀.pairReady, 0.65455);
});
test("小牌堆按现有数量取样，临时茶按实际描述生效", () => {
  assert.equal(
    metrics({ deck: [{ id: "SHIV" }], relics: ["BAG_OF_PREPARATION"] })
      .sampleSize,
    1,
  );
  assert.equal(
    draws({ relics: [{ id: "RED_VINE_TEA", description: "额外抽2张牌" }] }),
    7,
  );
});
