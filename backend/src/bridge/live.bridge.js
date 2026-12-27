class Live {
  async request(path, body) {
    const r = await fetch(require("../../../configs/settings").modUrl + path, {
      signal: AbortSignal.timeout(6000),
      ...(body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const j = await r.json();
    if (!r.ok || j.error || j.stable === false)
      throw Error(j.error || "游戏未稳定");
    return j.state || j;
  }
  read() {
    return this.request("state");
  }
  execute(cmd) {
    return this.request("action", cmd);
  }
}
module.exports = Live;
