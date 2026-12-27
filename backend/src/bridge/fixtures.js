const player = { hp: 38, maxHp: 80, gold: 136 };
function frame(scene, type, values, data) {
  const overlay = ["rewards", "card_selection"].includes(scene);
  return {
    player,
    context: overlay ? "combat" : scene,
    ...(overlay ? { overlay: { type: scene, ...data } } : { [scene]: data }),
    available_commands: values.map((v) => ({ type, ...v })),
  };
}
const fixtures = [
  frame(
    "combat",
    "play_card",
    [{ cardIndex: 0, targetIndex: 0 }, { cardIndex: 1 }],
    {
      energy: 2,
      enemies: [{ name: "训练假人", hp: 18 }],
      hand: [
        { name: "打击", cost: 1 },
        { name: "防御", cost: 1 },
      ],
    },
  ),
  frame("rewards", "select_reward", [{ rewardIndex: 0 }], {
    rewards: [{ description: "金币 × 25" }],
  }),
  frame("card_selection", "select_card", [{ cardIndex: 0 }, { cardIndex: 1 }], {
    cards: [{ name: "重击" }, { name: "抽两张牌" }],
  }),
  frame("map", "select_map_node", [{ index: 0 }, { index: 1 }], {
    availableNodes: [{ type: "精英" }, { type: "休息点" }],
  }),
  frame("rest", "rest_option", [{ option: "rest" }, { option: "smith" }], {}),
  frame(
    "event",
    "select_event_option",
    [{ optionIndex: 0 }, { optionIndex: 1 }],
    { options: [{ title: "失去生命" }, { title: "离开" }] },
  ),
  frame("shop", "shop_buy", [{ itemIndex: 0 }, { itemIndex: 1 }], {
    items: [
      { name: "药水", price: 49 },
      { name: "遗物", price: 130 },
    ],
  }),
];
module.exports = fixtures;
