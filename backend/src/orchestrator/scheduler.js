module.exports = class Scheduler {
  constructor(session) {
    this.session = session;
  }
  async onApplicationBootstrap() {
    await this.session.command({ op: "mock" });
    this.timer = setInterval(
      () => this.tick(),
      require("../../../configs/settings").interval,
    );
  }
  tick() {
    const s = this.session;
    const connected = s.bridge.panel.online;
    if (this.connected && !connected) s.log("面板心跳超时");
    this.connected = connected;
    if (s.bridge.readOnly && !connected) return;
    if (s.busy || s.bridge.replay || s.mode === "暂停") return;
    if (s.mode !== "自动" && !s.bridge.live) return;
    return s
      .command({ op: s.mode === "自动" ? "step" : "tick", id: s.snapshot.id })
      .catch((error) => console.warn(error.message));
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
};
