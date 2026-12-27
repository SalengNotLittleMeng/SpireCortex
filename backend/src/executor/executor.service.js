const validate = require("./validator"),
  key = require("../core/state-key");
module.exports = class Executor {
  constructor(bridge, store) {
    this.bridge = bridge;
    this.store = store;
  }
  reset() {
    this.last = null;
  }
  async execute(snapshot, cancelled) {
    const raw = await this.bridge.read();
    if (cancelled()) return;
    const command = validate(snapshot, raw, this.last);
    // 超时也保留去重标记，避免已送达的命令被重复执行。
    this.last = key(raw);
    const result = await this.bridge.execute(command);
    this.store.record({ ...snapshot, executed: command, result });
  }
};
