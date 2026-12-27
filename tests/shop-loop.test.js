const test = require("node:test");
const assert = require("node:assert/strict");
const gate = require("../backend/src/providers/model-gate");
const plan = require("../backend/src/coordination/model-planner");
const Policy = require("../backend/src/policies/llm.policy");
const normalize = require("../backend/src/core/normalize");
const submit = require("./strategy.fixture");
const { registry } = require("../backend/src/coordination/tool-registry");
const { catalog, validatePlan } = require("../backend/src/agents/shop/catalog");
function scene() {
  return normalize({
    context: "shop",
    player: {
      gold: 200,
      hp: 18,
      maxHp: 70,
      potions: [],
      potionCapacity: 1,
      deck: [],
      relics: [],
    },
    shop: {
      items: [
        { name: "过渡牌", type: "card", cost: 70, index: 2 },
        { name: "成长牌", type: "card", cost: 140, index: 6 },
        { name: "火焰药水", type: "potion", cost: 50, index: 8 },
      ],
    },
    available_commands: [
      ...[2, 6, 8].map((itemIndex) => ({ type: "shop_buy", itemIndex })),
      { type: "shop_leave" },
    ],
  });
}
const answer = (ids) => ({
  shopReview: {
    summary: "建议",
    plans: [{ ids, benefit: "补强", risk: "后续仍有压力" }],
  },
  usage: { total_tokens: 10 },
});
test("战略锁定成长牌，要求保留金币，调整预算后增加药水，再纠正遗漏药水的提交", async (t) => {
  gate.enable();
  t.after(() => gate.disable());
  const requests = [],
    rounds = [];
  const policy = new Policy({
    complete(messages) {
      const input = JSON.parse(messages[1].content);
      if (input.shop) {
        requests.push(input);
        return answer(["a0"]);
      }
      rounds.push(input);
      const args = {
        required: ["a1"],
        requirePotion: true,
        objective: "兼顾精英战与成长",
      };
      if (input.round <= 2)
        return {
          calls: [
            {
              tool: "analyzeShop",
              args: {
                ...args,
                reserve: input.round === 1 ? 30 : 10,
                feedback: "需要单次补偿",
              },
            },
          ],
        };
      const final = submit("a1");
      if (input.round === 4) final.decision.purchaseIds = ["a1", "a2"];
      return final;
    },
  });
  const state = scene();
  const result = await plan(state, { activePlan: submit("a0") }, policy, {});
  assert.equal(requests.length, 2);
  assert.equal(requests[1].previous.length, 2);
  assert.equal(requests[1].request.reserve, 10);
  assert.match(rounds[2].observations[1].result.error, /药水/);
  assert.equal(rounds[3].observations.at(-1).tool, "validatePurchasePlan");
  assert.equal(result.usage.total_tokens, 20);
  assert.equal(result.pick.cmd.itemIndex, 6);
  assert.equal(result.pick.label, "成长牌");
  const report = result.planning.reports.Shop.data;
  assert.equal(report.rounds.length, 3);
  assert.equal(report.rounds[2].rejected.length, 1);
  assert.deepEqual(report.selected.ids, ["a1", "a2"]);
  assert.equal(report.selected.remaining, 10);
  assert.equal(state.player.gold, 200);
});
test("模型关闭、重复追问、三次预算限制", async (t) => {
  const state = scene(),
    reports = {};
  let count = 0;
  const provider = {
    complete() {
      count++;
      return answer(["a1"]);
    },
  };
  const invoke = registry({ state, memory: {}, reports, provider });
  const call = (objective) =>
    invoke({ tool: "analyzeShop", args: { objective } }, undefined, {
      deadline: Date.now() + 5000,
      usage: { total_tokens: 0 },
    });
  await call("关闭");
  assert.equal(count, 0);
  gate.enable();
  t.after(() => gate.disable());
  for (const x of ["首次", "首次", "二次", "三次", "四次"]) await call(x);
  assert.equal(count, 3);
  assert.ok(reports.Shop.data.rounds[2].cached);
});
test("禁止伪造、重复、超预算、无槽及添水后买药", () => {
  const shop = catalog(scene());
  for (const ids of [["a9"], ["a0", "a0"], ["a0", "a1"]])
    assert.ok(validatePlan(shop, ids).error);
  assert.ok(validatePlan({ ...shop, freeSlots: 0 }, ["a2"]).error);
  assert.ok(validatePlan({ ...shop, blocked: true }, ["a2"]).error);
  assert.ok(validatePlan(shop, ["a1", "a2"], { reserve: 11 }).error);
  assert.ok(validatePlan(shop, ["a1"], { excluded: ["a1"] }).error);
});
