const test = require("node:test");
const assert = require("node:assert/strict");
const { toolsFor, manifest } = require("../backend/src/knowledge/service");
const { registry } = require("../backend/src/coordination/tool-registry");
test("药水和遗物整库均可查询，中英文与 ID 对应", () => {
  const tools = toolsFor({});
  for (const kind of ["potion", "relic"]) {
    const rows = require("../backend/data/knowledge/" + kind + "s.json");
    assert.equal(rows.length, manifest.counts[kind + "s"]);
    for (const x of rows) {
      assert.ok(x.name && x.en && x.description);
      assert.equal(
        tools["get_" + kind]({ [kind + "Id"]: x.id }).items[0].id,
        x.id,
      );
    }
  }
  assert.deepEqual(
    tools
      .get_potions({ ids: ["火焰药水", "Fire Potion", "POTION.FIRE_POTION"] })
      .items.map((x) => x.id),
    Array(3).fill("FIRE_POTION"),
  );
  assert.ok(
    tools.get_potion({ potionId: "PRECISION_POTION" }).items[0].unresolved,
  );
  assert.ok(tools.get_relic({ relicId: "SOZU" }).items[0].note);
  assert.ok(tools.search_potions({ limit: 99 }).error);
  assert.ok(tools.get_player_potions({}).unavailable);
});
test("战略工具保留槽位、重复药水和实机数据，不根据搜索结果推算容量", async () => {
  const state = {
    player: {
      potionCapacity: 4,
      potions: [
        null,
        { id: "FIRE_POTION", description: "现场值" },
        { id: "FIRE_POTION" },
        { id: "BLOCK_POTION" },
      ],
    },
  };
  const invoke = registry({ state, memory: {} });
  const r = await invoke({
    tool: "search_potions",
    args: { scope: "CURRENT_RUN", keyword: "火焰" },
    purpose: "核对槽位",
  });
  assert.deepEqual(r.slots, { capacity: 4, occupied: 3, free: 1 });
  assert.deepEqual(
    r.items.map((x) => x.slot),
    [1, 2],
  );
  assert.equal(r.items[0].description, "现场值");
  delete state.player.potionCapacity;
  assert.equal(toolsFor(state).get_player_potions({}).slots.free, null);
});
