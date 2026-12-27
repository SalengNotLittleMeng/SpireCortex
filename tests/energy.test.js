const test = require("node:test");
const assert = require("node:assert/strict");
const { supply, economy } = require("../backend/src/evaluation/cards/energy");
const seal = "SEAL_OF_GOLD";
function run(costs, gold, candidate = 2) {
  const player = {
    deck: costs.map((cost) => ({ id: "TEST", cost })),
    gold,
    relics: [seal, "RING_OF_THE_SNAKE"],
  };
  return economy(
    player,
    [{ actionId: "take", cards: [{ cost: candidate }] }, { skip: true }],
    supply(player),
  );
}
test("seal affordability updates without changing deck", () => {
  assert.equal(supply({ gold: 226 }).effectiveEnergy, 3);
  for (const [gold, turns, energy] of [
    [2, 0, 3],
    [3, 1, 4],
    [226, 75, 4],
    [311, 103, 4],
    [null, null, null],
  ]) {
    const s = supply({ gold, relics: [{ id: seal }] });
    assert.equal(s.sealOfGoldTurns, turns);
    assert.equal(s.effectiveEnergy, energy);
  }
});
test("same hand under both budgets, distinct from total cost", () => {
  const [a, b] = run([2, 2, 1, 0, 0]);
  assert.equal(a.regular.baseline.highCostConflictRate, 1);
  assert.deepEqual(b.regular.baseline, {
    highCostConflictRate: 0,
    maxPlayableCards: 4,
    energyUtilization: 1,
  });
  assert.equal(
    run([1, 1, 1, 1, 1], 226)[0].regular.baseline.highCostConflictRate,
    0,
  );
  assert.equal(run([1, 2, 2], 226)[0].regular.baseline.energyUtilization, 1);
});
test("forced play is conditional, delta includes probability of drawing candidate", () => {
  const { regular, opening } = run([1, 1, 1, 1, 1, 1, 1], 226, 3)[0];
  assert.equal(regular.draw, 5);
  assert.equal(opening.draw, 7);
  assert.equal(regular.candidates[0].otherPlayable, 1);
  assert.equal(regular.candidates[0].actionsLost, 2);
  assert.equal(regular.candidates[0].delta.maxPlayableCards, 0);
  const r = run([2, 1, 1, 1, 1], 226, 3)[0];
  assert.equal(r.regular.candidates[0].delta.highCostConflictRate, 0.66667);
  assert.equal(r.opening.candidates[0].delta.highCostConflictRate, 1);
});
test("unknown and unaffordable cards are never counted as free plays", () => {
  for (const c of ["X", 5]) {
    const r = run([0, 1, "X"], 2, c)[0].regular;
    assert.equal(r.baseline.maxPlayableCards, 2);
    assert.equal(r.candidates[0].actionsLost, null);
  }
});
