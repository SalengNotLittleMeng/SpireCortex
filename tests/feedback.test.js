const test = require("node:test");
const assert = require("node:assert/strict");
const skip = require("../backend/src/orchestrator/decision-filter");
const normalize = require("../backend/src/core/normalize");
const Continuity = require("../backend/src/memory/log-continuity");
const { DatabaseSync } = require("node:sqlite");
test("同一路径恢复，进度超前需手动关联，分支与异种子隔离", () => {
  const db = new DatabaseSync(":memory:");
  const s = {
    scene: "rest",
    seed: "abc",
    act: 1,
    character: "SILENT",
    floor: 2,
    floorHistory: ["fight", "rest"],
  };
  function enter(id, state = s) {
    const memory = { runId: id };
    const log = new Continuity(db);
    log.observe(state, memory, {});
    return log;
  }
  enter("one");
  assert.equal(enter("two").active.id, "one");
  const higher = { ...s, floor: 3, floorHistory: [...s.floorHistory, "shop"] };
  const next = enter("next", higher);
  assert.equal(next.active.pending.floor, 2);
  assert.deepEqual(next.active.links, []);
  next.choose("next", true);
  assert.deepEqual(enter("reload", higher).active.links, ["one"]);
  assert.equal(
    enter("branch", { ...higher, floorHistory: ["other"] }).active.id,
    "branch",
  );
  assert.equal(enter("other", { ...s, seed: "xyz" }).active.id, "other");
  db.close();
});
test("战斗选牌与战后奖励分离，金币、打开卡包和唯一动作均无需推理", () => {
  const raw = {
    context: "combat",
    overlay: {
      type: "card_selection",
      screen: "NChooseACardSelectionScreen",
      cards: [{ index: 0 }, { index: 1 }],
    },
    available_commands: [
      { type: "select_card", cardIndex: 0 },
      { type: "skip" },
    ],
  };
  assert.ok(skip(normalize(raw)));
  raw.overlay.isCardReward = true;
  assert.equal(skip(normalize(raw)), null);
  assert.ok(
    skip(
      normalize({
        context: "map",
        available_commands: [{ type: "select_map_node", index: 0 }],
      }),
    ),
  );
  const reward = {
    context: "combat",
    overlay: { type: "rewards", rewards: [{ type: "gold" }, { type: "card" }] },
    available_commands: [
      { type: "select_reward", rewardIndex: 0 },
      { type: "select_reward", rewardIndex: 1 },
      { type: "proceed" },
    ],
  };
  assert.ok(skip(normalize(reward)));
  reward.overlay.rewards[0].type = "potion";
  reward.overlay.rewards.pop();
  reward.available_commands.splice(1, 1);
  assert.equal(skip(normalize(reward)), null);
});
test("事件先古牌按正式名与别名提供牌面", () => {
  const state = {
    data: { options: [{ description: "获得至亮之焰和涅奥之怒" }] },
    player: {},
  };
  const refs = require("../backend/src/knowledge/ancient").recall(state);
  assert.equal(refs.length, 2);
  const tools = require("../backend/src/knowledge/service").toolsFor(state);
  for (const cardId of ["至亮之炎", "捏奥之怒"])
    assert.ok(tools.get_card({ cardId }).items[0].description);
});
test("大卡组保留附魔操作，变化不是抓牌", () => {
  const op = require("../backend/src/coordination/card-operation");
  const s = {
    scene: "card_selection",
    data: {
      promptKey: "TO_ENCHANT",
      cards: Array(40).fill({ type: "Skill", description: "长".repeat(150) }),
    },
    actions: [],
  };
  const source = {
    options: [
      { description: "攻击牌附魔：锋利" },
      { description: "技能牌附魔：灵巧" },
      { description: "选择一张牌变化" },
    ],
  };
  assert.deepEqual(op(s, source).possibleEffects, ["技能牌附魔：灵巧"]);
  s.data.promptKey = "TO_TRANSFORM";
  assert.match(op(s, source).instruction, /替换/);
});
test("购物最终组合决定删牌提示", () => {
  const notice = require("../backend/src/agents/shop/removal-notice");
  const s = {
    scene: "shop",
    data: { items: [{ type: "card_removal" }] },
    actions: [{ id: "b", cmd: { type: "shop_buy", itemIndex: 0 } }],
  };
  const d = {
    pick: { id: "a" },
    planning: {
      reports: {
        Shop: { data: { selected: { ids: ["a", "b"] } } },
        Deck: { data: { removal: { recommended: { name: "打击" } } } },
      },
    },
    reason: "已核对",
  };
  notice(s, d);
  assert.match(d.removalNotice, /第2笔删牌 · 打击/);
  d.planning.reports.Shop.data.selected.ids = ["a"];
  notice(s, d);
  assert.match(d.removalNotice, /本轮不删牌/);
});
