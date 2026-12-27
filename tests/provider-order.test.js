const test = require("node:test");
const assert = require("node:assert/strict");
const parse = require("../backend/src/providers/json-response");
const order = require("../backend/src/providers/order-messages");
const skip = require("../backend/src/orchestrator/decision-filter");
test("仅剥离完整根对象后的多余闭括号，保留字符串和原始记录", () => {
  const value = {
    decision: { id: "a2", reason: '}"{\\]' },
    calls: [{ id: 2 }],
  };
  for (const tail of ["}", "]}", " } ] }"]) {
    const content = JSON.stringify(value) + tail;
    const diagnostic = {};
    assert.deepEqual(parse({ message: { content } }, diagnostic), value);
    assert.equal(diagnostic.rawContent, content);
    assert.match(diagnostic.repairResult, /多余闭括号/);
    assert.throws(() =>
      parse({ message: { content }, finish_reason: "length" }, {}),
    );
  }
  for (const content of [
    '{"x":1',
    "{}{}",
    "{}解释}",
    '{"x":]}',
    "[]}",
    '{"x":"}}',
  ])
    assert.throws(() => parse({ message: { content } }, {}));
});
test("稳定上下文字段在前，保留数组顺序及原消息", () => {
  const body = {
    round: 1,
    actions: [{ id: "a2" }, { id: "a1" }],
    player: { hp: 3, deck: ["b", "a"] },
    character: "SILENT",
    observations: [],
  };
  const msgs = [
    { role: "system", content: "固定" },
    { role: "user", content: JSON.stringify(body) },
  ];
  const result = order(msgs);
  assert.deepEqual(JSON.parse(result[1].content), body);
  assert.equal(msgs[1].content, JSON.stringify(body));
  assert.deepEqual(order(result), result);
  assert.equal(result[0], msgs[0]);
  assert.ok(
    result[1].content.startsWith('{"character":"SILENT","player":{"deck"'),
  );
  assert.deepEqual(
    order([
      msgs[0],
      {
        role: "user",
        content: JSON.stringify(
          { ...body, player: { deck: ["b", "a"], hp: 3 } },
          Object.keys({ ...body, deck: 1, hp: 1, id: 1 }),
        ),
      },
    ]),
    result,
  );
});
test("战斗、手牌选择及战斗内选牌仅观察，保留战后奖励", () => {
  const state = { room: "combat", data: {}, actions: [{}, {}], agent: "Deck" };
  for (const scene of ["combat", "hand_select", "card_selection"])
    assert.equal(skip({ ...state, scene }), "战斗中，仅观察");
  assert.equal(
    skip({ ...state, scene: "card_selection", data: { isCardReward: true } }),
    null,
  );
});
