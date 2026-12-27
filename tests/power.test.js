const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  prepare,
  simulate,
} = require("../backend/src/evaluation/power/route-simulator");
const { evaluate } = require("../backend/src/evaluation/power/power-estimator");
const {
  getBaseline,
} = require("../backend/src/evaluation/power/baseline-model");
const query = {
  act: 1,
  floor: 0,
  character: "A",
  gameVersion: "test",
  ascension: 1,
};
test("版本不匹配时退回先验，可信权重控制向基准收缩", () => {
  const rows = [{ ...query, mean: 2 }];
  assert.equal(getBaseline(query, rows).mean, 2);
  assert.equal(getBaseline({ ...query, act: 2 }, rows).source, "heuristic");
  assert.equal(evaluate(query, { overall: 2, confidence: 0.5 }).relative, 1.5);
  assert.throws(() => evaluate(query, { overall: -2 }));
  const profile = evaluate(query, { dimensions: { aoe: 2 } });
  assert.ok(profile.effective.group > profile.effective.normal);
});
function run(types, power = 1, hp = 80, gameVersion) {
  const nodes = types.map((type, i) => ({
    type,
    coord: { row: i + 1, col: 0 },
  }));
  return simulate(
    nodes,
    prepare(
      { gameVersion, player: { hp, maxHp: 80, gold: 150 }, actMap: { nodes } },
      { overall: power },
    ),
  );
}
test("相同种子可复现，早购影响精英损血，战力增益能降低风险", () => {
  const early = run(["Shop", "Elite"]);
  assert.deepEqual(early, run(["Shop", "Elite"]));
  assert.ok(early.finalHp > run(["Elite", "Shop"]).finalHp);
  assert.ok(run(["Elite", "Boss"], 2).risk < run(["Elite", "Boss"], 0.5).risk);
});
test("治疗不产生自动成长，死亡后不再恢复", () => {
  assert.equal(run(["RestSite"], 1, 20).gain, 0);
  const dead = run(["Boss", "RestSite"], 1, 1, "other");
  assert.equal(dead.risk, 1);
  assert.equal(dead.finalHp, null);
});

test("按章读取社区分布，未知版本标记参考，版本冲突回退", () => {
  const { forAct } = require("../backend/src/evaluation/parameters");
  assert.equal(forAct(1, "0.113.1").unknownCombat, 0.1869);
  assert.equal(forAct(3, "v0.113.1").shopSpend, 250);
  assert.match(forAct(2).source, /reference/);
  assert.equal(forAct(1, "other").source, "heuristic");
  // 实测存在零伤通关。存活者可以休息，已死亡者不能复活。
  const boss = run(["Boss"], 1, 1);
  assert.ok(boss.risk > 0 && boss.risk < 1);
  assert.equal(run(["Boss", "RestSite"], 1, 1).risk, boss.risk);
});
