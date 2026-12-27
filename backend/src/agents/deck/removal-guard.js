const config = require("../../evaluation/parameters/removal.json");
const library = new Map(
  require("../../../data/knowledge/cards.json").map((c) => [c.id, c]),
);
const eternal = (c) => c?.keywords?.some((k) => /^(eternal|永恒)$/i.test(k));
// An explicit prohibition wins over any heuristic, model opinion or older snapshot.
function allowed(c) {
  return (
    !!c?.id &&
    c.removable !== false &&
    !c.isEternal &&
    !eternal(c) &&
    !eternal(library.get(c.id)) &&
    !config.neverRemove.includes(c.id)
  );
}
function eligible(state, record) {
  return state.player.deck?.some(
    (c) =>
      c.instanceId === record.instanceId && c.id === record.id && allowed(c),
  );
}
function protectedCards(state) {
  return (state.player.deck || [])
    .filter((c) => c.id && !allowed(c))
    .map((c) => ({
      id: c.id,
      name: c.name || library.get(c.id)?.name || c.id,
    }));
}
// Only a guard for public prose. Actual removal commands are checked by exact card instance.
function unsafe(state, value) {
  const names = protectedCards(state)
    .flatMap((c) => [c.name, c.id])
    .filter((n) => n.length > 1);
  if (!names.length) return false;
  names.push("永恒诅咒", "永恒的诅咒", "Eternal");
  const texts = [];
  function collect(v) {
    if (typeof v === "string") texts.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(collect);
  }
  collect(value);
  return texts.some((text) =>
    text.split(/[。；，,;！\n]/).some((part) => {
      if (
        /(?:不可|不能|无法|不建议|无需|不应|不|禁止|避免|别)(?:被|再|优先)?(?:删|移除|清除|剔除|净化)|cannot remove|can't remove|unremovable/i.test(
          part,
        )
      )
        return false;
      return (
        /删|移除|清除|净化|剔除|remove|purge/i.test(part) &&
        names.some((name) => part.toLowerCase().includes(name.toLowerCase()))
      );
    }),
  );
}
function selectable(state, card) {
  if (!allowed(card)) return false;
  const deck = state.player.deck || [];
  if (card.instanceId && deck.some((c) => c.instanceId))
    return eligible(state, card);
  const copies = deck.filter((c) => c.id === card.id);
  return copies.every(allowed);
}
module.exports = { allowed, eligible, protectedCards, unsafe, selectable };
