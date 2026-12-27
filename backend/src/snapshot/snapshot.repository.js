const { DatabaseSync } = require("node:sqlite");
module.exports = class SnapshotRepository {
  constructor() {
    this.db = new DatabaseSync(require("../../../configs/settings").database);
    this.db.exec(
      "create table if not exists log(id integer primary key, payload text)",
    );
  }
  save(snapshot) {
    return Number(
      this.db
        .prepare("insert into log(payload) values(?)")
        .run(JSON.stringify(snapshot)).lastInsertRowid,
    );
  }
  record(snapshot) {
    this.db
      .prepare("update log set payload=? where id=?")
      .run(JSON.stringify(snapshot), snapshot.id);
  }
  get(id) {
    const row = this.db.prepare("select payload from log where id=?").get(id);
    if (!row) throw Error("快照不存在");
    return JSON.parse(row.payload);
  }
  list() {
    return this.db
      .prepare(
        "select id,json_extract(payload,'$.state.scene') scene from log order by id desc limit 50",
      )
      .all();
  }
  onModuleDestroy() {
    this.db.close();
  }
};
