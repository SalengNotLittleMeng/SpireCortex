// 历史局面只读，永远不能转发到实机。
module.exports = class ReplayBridge {
  constructor(snapshot) {
    this.snapshot = snapshot;
  }
  read() {
    return this.snapshot.raw;
  }
  execute() {
    throw Error("回放禁止执行");
  }
};
