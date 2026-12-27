const test = require("node:test");
const assert = require("node:assert/strict");
const react = require("../backend/src/coordination/react-engine");

test("map strategy sees growth alongside risk before requesting tools", async () => {
  const routes = [0.503, 0.408, null].map((gain, i) => ({
    routeId: "r" + i,
    actionId: "a" + i,
    path: ["11:" + i],
    elites: i === 0 ? 1 : 0,
    firstElite: i === 0 ? 1 : null,
    rests: 1,
    projection: {
      gain, gold: gain === null ? null : 120, finalHp: gain === null ? null : 25,
      nearSteps: 3, risk: gain === null ? 1 : 0.1, nearRisk: 0, p10: 0,
    },
  }));
  const answer = await react({
    state: {
      agent: "Map", scene: "map", actMap: { nodes: [{}] },
      player: { hp: 61, maxHp: 70 }, actions: [],
    },
    strategy: {}, routes: new Map(),
    invoke: async () => ({ routes }),
  }, {
    async complete(messages) {
      const [first] = JSON.parse(messages[1].content).observations;
      assert.deepEqual(first.result.routes, routes.map(({ projection, ...row }) =>
        ({ ...row, ...projection })));
      return { checked: true };
    },
  });
  assert.equal(answer.checked, true);
});
