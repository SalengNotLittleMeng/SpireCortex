const aliases = { BRIGHTEST_FLAME: ["至亮之炎"], NEOWS_FURY: ["捏奥之怒"] };
const ancient = require("../../data/knowledge/cards.json").filter(
  (c) => c.rarity === "先古",
);
// Attach the actual effect when an event mentions only the name of a granted card.
function recall(state) {
  const text = JSON.stringify([
    state.data?.options,
    state.data?.items,
    state.data?.cards,
    state.player?.deck,
  ]);
  return ancient
    .filter((c) =>
      [c.name, c.id, ...(aliases[c.id] || [])].some((s) => text.includes(s)),
    )
    .map(
      ({
        id,
        name,
        cost,
        type,
        description,
        keywords,
        upgradedDescription,
      }) => ({
        id,
        name,
        cost,
        type,
        description,
        keywords,
        upgradedDescription,
      }),
    );
}
module.exports = { aliases, recall };
