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
const curses = new Set(
  require("../../../data/knowledge/cards.json")
    .filter((c) => c.type === "诅咒")
    .map((c) => "CARD." + c.id),
);
const picked = (list) => list?.filter((x) => x.was_picked).length || 0;
const count = (list) => list?.length || 0;
const acts = [0, 1, 2].map((index) => {
  const rooms = { monster: 0, event: 0, treasure: 0, shop: 0 };
  const groups = new Map();
  for (const run of runs)
    for (const p of run.map_point_history[index] || []) {
      const room = p.rooms[0],
        s = p.player_stats[0];
      if (
        p.map_point_type !== "unknown" ||
        !s ||
        !room ||
        !(room.room_type in rooms)
      )
        continue;
      if (room.room_type !== "event") {
        rooms[room.room_type]++;
        continue;
      }
      const choices = s.event_choices?.map(
        (c) =>
          c.title?.key
            ?.split(".options.")
            .pop()
            ?.replace(/\.title$/, "") || "?",
      );
      if (!choices?.length) continue;
      rooms.event++;
      const key =
        room.model_id.replace(/^EVENT\./, "") +
        ":" +
        choices.join(">") +
        (p.rooms.some((r) => r.turns_taken > 0) ? "#combat" : "");
      const totals = groups.get(key) || { n: 0 };
      totals.n++;
      const bad = s.cards_gained?.filter((c) => curses.has(c.id)).length || 0;
      const delta = {
        hp: s.hp_healed - s.damage_taken,
        max: s.max_hp_gained - s.max_hp_lost,
        gold: s.gold_gained - s.gold_lost - s.gold_spent - s.gold_stolen,
        relic:
          picked(s.relic_choices) +
          count(s.bought_relics) -
          count(s.relics_removed),
        upgrade:
          count(s.upgraded_cards) -
          count(s.downgraded_cards) +
          count(s.cards_enchanted),
        card: count(s.cards_gained) - bad,
        curse: bad,
        remove: count(s.cards_removed),
        transform: count(s.cards_transformed),
        potion:
          picked(s.potion_choices) -
          count(s.potion_used) -
          count(s.potion_discarded),
      };
      for (const [k, v] of Object.entries(delta)) {
        if (!Number.isFinite(v)) throw Error(key + k);
        if (v) totals[k] = (totals[k] || 0) + v;
      }
      groups.set(key, totals);
    }
  const events = Object.fromEntries(
    [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, t]) => {
        for (const k of Object.keys(t))
          if (k !== "n") t[k] = +(t[k] / t.n).toFixed(3);
        return [key, t];
      }),
  );
  console.log(runs.length, rooms, groups.size, curses.size);
  return { rooms, events };
});
fs.writeFileSync(
  __dirname + "/unknown.json",
  JSON.stringify(
    { gameVersion: "v0.113.1", runs: runs.length, acts },
    null,
    2,
  ) + "\n",
);
