const test = require("node:test");
const assert = require("node:assert/strict");
const {
  prepare,
  simulate,
} = require("../backend/src/evaluation/power/route-simulator");
const {
  roomType,
  unknownPool,
  eventGrowth,
} = require("../backend/src/evaluation/power/unknown-model");
const data = require("../backend/src/evaluation/parameters/unknown.json");
test("问号按章保留选择次数，佛珠仅替换普通战斗", () => {
  for (const [i, a] of data.acts.entries()) {
    const pool = unknownPool(i + 1, "0.113.1");
    assert.equal(pool.choices.length, a.rooms.event);
    assert.equal(roomType(pool, 0, 0.2, false), "normal");
    assert.equal(roomType(pool, 0, 0.2, true), "event");
    assert.equal(roomType(pool, 0.201, 0.2, true), "shop");
    assert.equal(
      roomType(pool, 0.2 + 0.8 * (pool.shop + pool.treasure / 2), 0.2, true),
      "treasure",
    );
    assert.equal(roomType(pool, 0.99, 0.2, false), "event");
    assert.ok(pool.choices.reduce((n, e) => n + eventGrowth(e), 0) > 0);
  }
});
test("佛珠事件的资源影响后续营火和商店，不污染真实玩家", () => {
  const nodes = ["Unknown", "RestSite", "Shop"].map((type, row) => ({
    type,
    coord: { row: row + 1 },
  }));
  const player = {
    hp: 20,
    maxHp: 80,
    gold: 10,
    relics: [{ id: "JUZU_BRACELET" }],
  };
  const env = prepare({ player, actMap: { nodes } }, { overall: 1 });
  env.params.unknownCombat = 1;
  env.params.shopSpend = 125;
  env.pool = { choices: [{ hp: -3, max: 10, gold: 120, relic: 1 }] };
  const result = simulate(nodes, env);
  assert.equal(result.finalHp, 44);
  assert.equal(result.p10, 17);
  assert.equal(result.gold, 5);
  assert.ok(result.gain > 0.12);
  assert.deepEqual(result, simulate(nodes, env));
  assert.equal(player.hp, 20);
  env.pool.choices = [{ hp: -22, combat: true }];
  assert.equal(simulate(nodes, env).risk, 1);
  env.pool.choices = [{ gold: -11, relic: 1 }];
  assert.equal(simulate(nodes.slice(0, 1), env).gain, 0);
});
