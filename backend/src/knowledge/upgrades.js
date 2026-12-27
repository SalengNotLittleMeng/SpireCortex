// Shared immutable-by-convention lookup; return copies in public tools.
module.exports = new Map(
  require("../../data/knowledge/upgrades.json").map((row) => [row.id, row]),
);
