const key = require("../core/state-key");
class PanelBridge {
  lastSeen = 0;
  revision = 0;
  get online() {
    return Date.now() - this.lastSeen < 5000;
  }
  update(raw) {
    if (!this.online || key(raw) !== key(this.raw)) this.revision++;
    this.lastSeen = Date.now();
    this.raw = raw;
  }
  read() {
    if (!this.online) throw Error("面板离线");
    return this.raw;
  }
  execute() {
    throw Error("面板连接只读");
  }
  describe() {
    const { context, act, floor, combat, player, overlay } = this.raw || {};
    return {
      online: this.online,
      lastSeen: this.lastSeen,
      revision: this.revision,
      scene: overlay?.type || context,
      act,
      floor,
      round: combat?.round,
      hp: player?.hp,
      maxHp: player?.maxHp,
    };
  }
}
module.exports = PanelBridge;
