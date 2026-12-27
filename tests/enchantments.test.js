const test = require("node:test");
const assert = require("node:assert/strict");
const { toolsFor } = require("../backend/src/knowledge/service");
const operation = require("../backend/src/coordination/card-operation");
const t = toolsFor({
  player: {
    deck: [{ name: "飞镖", enchantmentId: "VIGOROUS" }, { name: "飞镖" }],
  },
});
test("附魔与能力分开，保留实例差异", () => {
  assert.equal(t.search_enchantments({}).total, 22);
  assert.deepEqual(
    t.get_keyword({ keyword: "腐化" }).items.map((x) => x.id),
    ["CORRUPTION", "CORRUPTED"],
  );
  assert.match(
    t.get_enchantment({ enchantmentId: "活力8" }).items[0].note,
    /多段生效/,
  );
  assert.match(
    t.get_enchantment({ enchantmentId: "Instinct" }).items[0].note,
    /乘2/,
  );
  assert.match(
    t.get_enchantment({ enchantmentId: "ENCHANTMENT.CORRUPTED" }).items[0].note,
    /失血不按段数/,
  );
  const [a, b] = t.get_deck_details({}).items;
  assert.equal(a.enchantment.name, "活力");
  assert.equal(b.enchantment, undefined);
});
test("事件与选牌均提示活力，忽略锁定项", () => {
  const event = t.get_event({ eventId: "STONE_OF_ALL_TIME" }).items[0];
  const push = event.options.find((o) => o.key.endsWith(".PUSH"));
  assert.equal(push.enchantments[0].id, "VIGOROUS");
  const op = operation(
    {
      scene: "card_selection",
      data: {
        screen: "NDeckEnchantSelectScreen",
        cards: [{ type: "Attack", name: "飞镖" }],
      },
      actions: [],
    },
    {
      options: [
        { description: "失去6生命。附魔一张攻击牌：活力8。" },
        { locked: true, description: "附魔：腐化" },
      ],
    },
  );
  assert.deepEqual(op.enchantments, push.enchantments);
});
