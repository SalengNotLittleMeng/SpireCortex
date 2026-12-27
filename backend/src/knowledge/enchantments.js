const library = require("../../data/knowledge/enchantments.json");
function find(value) {
  const key = String(value ?? "")
    .trim()
    .replace(/^enchantment[.:]/i, "")
    .replace(/\s*\d+$/, "")
    .toLowerCase();
  return library.items.find((x) =>
    [x.id, x.name, x.en].some((s) => s.toLowerCase() === key),
  );
}
function hints(texts = []) {
  const rows = library.items.filter((x) =>
    texts.some((t) => t?.includes("附魔") && t.includes(x.name)),
  );
  return rows.length ? { enchantments: structuredClone(rows) } : {};
}
module.exports = { library, find, hints };
