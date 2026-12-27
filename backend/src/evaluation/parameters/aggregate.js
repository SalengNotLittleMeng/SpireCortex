const fs = require("node:fs"),
  zlib = require("node:zlib");
const rows = zlib
  .gunzipSync(fs.readFileSync(process.argv[2]))
  .toString()
  .trim()
  .split("\n")
  .map(JSON.parse);
const runs = [
  ...new Map(
    rows
      .filter(
        (r) =>
          r.run_hash &&
          r.build_id === "v0.113.1" &&
          r.game_mode === "standard" &&
          !r.is_custom_game &&
          !r.modifiers?.length &&
          r.players.length === 1,
      )
      .map((r) => [r.run_hash, r]),
  ).values(),
];
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const quantiles = (a, n) => {
  a.sort((a, b) => a - b);
  return Array.from(
    { length: n },
    (_, i) => a[Math.floor(((i + 0.5) * a.length) / n)],
  );
};
const acts = [0, 1, 2].map((index) => {
  const unknown = [],
    shops = [],
    damage = { normal: [], group: [], elite: [], boss: [] },
    gold = { normal: [], elite: [] };
  for (const r of runs)
    for (const p of r.map_point_history[index] || []) {
      const room = p.rooms[0],
        s = p.player_stats[0];
      if (!room || !s) continue;
      const type = room.room_type;
      if (p.map_point_type === "unknown")
        unknown.push(Number(type === "monster"));
      if (type === "shop" && s.gold_spent > 0) shops.push(s.gold_spent);
      if (
        !["monster", "elite", "boss"].includes(type) ||
        !(room.turns_taken > 0)
      )
        continue;
      const kind =
        type === "monster"
          ? room.monster_ids?.length > 1
            ? "group"
            : "normal"
          : type;
      if (Number.isFinite(s.damage_taken) && s.damage_taken >= 0)
        damage[kind].push(s.damage_taken);
      if (s.current_hp > 0 && type !== "boss" && Number.isFinite(s.gold_gained))
        gold[type === "monster" ? "normal" : "elite"].push(s.gold_gained);
    }
  return {
    unknownCount: unknown.length,
    unknownCombat: +avg(unknown).toFixed(4),
    shopCount: shops.length,
    shopSpend: quantiles(shops, 1)[0],
    groupChance: +(
      damage.group.length /
      (damage.normal.length + damage.group.length)
    ).toFixed(4),
    gold: Object.fromEntries(
      Object.entries(gold).map(([k, a]) => [k, Math.round(avg(a))]),
    ),
    damage: Object.fromEntries(
      Object.entries(damage).map(([k, a]) => [
        k,
        { count: a.length, quantiles: quantiles(a, 50) },
      ]),
    ),
  };
});
console.log(
  rows.length,
  runs.length,
  acts.map(({ damage, ...x }) => [
    x,
    Object.values(damage).map((v) => v.count),
  ]),
);
fs.writeFileSync(
  "backend/src/evaluation/parameters/community.json",
  JSON.stringify(
    {
      source:
        "https://spire-codex.com/api/exports/runs?version=v0.113.1&limit=2000",
      gameVersion: "v0.113.1",
      runs: runs.length,
      acts,
    },
    null,
    2,
  ),
);
