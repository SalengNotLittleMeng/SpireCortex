const { createHash } = require("node:crypto");
const hash = (v) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
// Persist only the log grouping. Never replay old decisions, deck instances or cached plans.
module.exports = class LogContinuity {
  constructor(db) {
    this.db = db;
    db.exec(
      "CREATE TABLE IF NOT EXISTS run_log_head (key TEXT PRIMARY KEY, payload TEXT NOT NULL)",
    );
  }
  reset() {
    this.active = null;
  }
  save() {
    const a = this.active;
    this.db
      .prepare("INSERT OR REPLACE INTO run_log_head VALUES (?,?)")
      .run(a.key, JSON.stringify(a));
  }
  observe(s, context, memory) {
    if (s.scene === "main_menu" || s.scene === "character_select") {
      this.reset();
      return;
    }
    if (s.scene === "unknown") return;
    if (s.scene === "game_over") {
      if (this.active) {
        context.runId = this.active.id;
        this.active.finished = true;
        this.save();
      }
      return;
    }
    if (
      s.seed == null ||
      s.seed === "" ||
      !s.character ||
      !Number.isInteger(s.floor) ||
      !Array.isArray(s.floorHistory)
    )
      return;
    const key = hash([s.seed, s.character, s.ascension, s.playerCount]);
    const path = s.floorHistory.map(hash);
    const signature = hash([key, s.act, s.floor, path, s.currentCoord]);
    let a = this.active;
    if (
      !a ||
      a.key !== key ||
      a.finished ||
      a.floor > s.floor ||
      a.id !== context.runId
    ) {
      const old = JSON.parse(
        this.db.prepare("SELECT payload FROM run_log_head WHERE key=?").get(key)
          ?.payload || "null",
      );
      a = { key, id: context.runId, links: [] };
      if (old && !old.finished && s.floor > 0) {
        if (old.signature === signature) a = old;
        else if (s.floor > old.floor && old.path.every((v, i) => path[i] === v))
          a.pending = { floor: old.floor, ids: [old.id, ...old.links] };
      }
      this.active = a;
    }
    memory.runId = context.runId = a.id;
    if (a.signature !== signature) {
      Object.assign(a, { floor: s.floor, signature, path });
      this.save();
    }
  }
  choose(id, join) {
    const a = this.active;
    if (!a?.pending || a.id !== id) throw Error("续接请求已失效");
    if (join) a.links = [...new Set(a.pending.ids)];
    delete a.pending;
    this.save();
  }
};
