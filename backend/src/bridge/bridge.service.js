const Panel = require("./panel.bridge");
const Mock = require("./mock.bridge"),
  Live = require("./live.bridge"),
  Replay = require("./replay.bridge");
module.exports = class BridgeService {
  panel = new Panel();
  get readOnly() {
    return this.current === this.panel;
  }
  current = new Mock();
  get live() {
    return this.readOnly || this.current instanceof Live;
  }
  get replay() {
    return this.current instanceof Replay;
  }
  connect(source, snapshot) {
    this.current =
      source === "panel"
        ? this.panel
        : source === "live"
          ? new Live()
          : source === "replay"
            ? new Replay(snapshot)
            : new Mock();
  }
  read() {
    return this.current.read();
  }
  execute(command) {
    return this.current.execute(command);
  }
};
