const test = require("node:test");
const assert = require("node:assert/strict");
const pilot = require("../backend/src/evaluation/silent-pilot");
const MapAgent = require("../backend/src/agents/map/map.agent");
const coord = { row: 2, col: 0 };
const s = {
  playerCount: 1,
  character: "SILENT",
  gameVersion: "v0.113.1",
  ascension: 10,
  act: 1,
  floor: 2,
  actions: [],
  actMap: {
    startCoords: [coord],
    bossCoord: coord,
    nodes: [{ coord, type: "Boss" }],
  },
  player: {
    hp: 56,
    maxHp: 70,
    deck: [
      "ASCENDERS_BANE",
      ...Array(5).fill("DEFEND_SILENT"),
      "NEUTRALIZE",
      ...Array(5).fill("STRIKE_SILENT"),
      "SURVIVOR",
    ].map((id) => ({
      id,
      cost: id === "ASCENDERS_BANE" ? -1 : id === "NEUTRALIZE" ? 0 : 1,
      upgradeLevel: 0,
    })),
    potions: [],
    relics: ["RING_OF_THE_SNAKE", "SMALL_CAPSULE", "BEATING_REMNANT"].map(
      (id) => ({ id }),
    ),
  },
};
test("验证集真实样本与 Python ONNX 输出一致", async () => {
  const [y] = await pilot.infer([
    {
      ...pilot.encode(s),
      "room:Monster": 1,
      "enemy:LEAF_SLIME_S": 1,
      "enemy:TWIG_SLIME_M": 1,
      "enemy:TWIG_SLIME_S": 1,
    },
  ]);
  assert.ok(Math.abs(y - 2.629813) < 1e-5);
});
test("Nest 正式路线服务启用模型，不适用时降级", async (t) => {
  process.env.DB = ":memory:";
  const app = await require("../backend/src/main")();
  await app.init();
  t.after(() => app.close());
  const map = app.get(MapAgent);
  const result = await map.analyze({ state: s });
  assert.ok(result.simulation.expectedLoss.boss > 0);
  for (let ascension = 0; ascension < 10; ascension++) {
    const state = { ...s, ascension };
    const report = await map.analyze({ state });
    assert.ok(report.simulation.forecast.startsWith("A" + ascension + " ·"));
    assert.match(report.simulation.forecast, /跨难度未校准/);
    const comparison = await map.compare(state, [
      { state, actionId: "a0", label: "跳过" },
    ]);
    assert.equal(comparison.shared, false);
    assert.equal(comparison.groups[0].source, report.simulation.forecast);
  }
  for (const diff of [
    ...[null, undefined, -1, 11, 1.5, "0"].map((ascension) => ({ ascension })),
    { playerCount: 2 },
    { character: "IRONCLAD" },
    { gameVersion: "unknown" },
  ]) {
    assert.equal(
      (await map.analyze({ state: { ...s, ...diff } })).simulation.forecast,
      null,
    );
  }
});
