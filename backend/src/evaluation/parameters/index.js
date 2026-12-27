const defaults = require("./assumptions");
const data = require("./community.json");
// The bridge may omit the build. Mark this as a reference, never an exact match.
function forAct(act, version) {
  const row = data.acts[act - 1];
  const known = !!version;
  if (
    !row ||
    (known && String(version).replace(/^v/, "") !== data.gameVersion.slice(1))
  )
    return { ...defaults, source: "heuristic" };
  return {
    ...row,
    source:
      "Spire Codex " +
      data.gameVersion +
      " / " +
      data.runs +
      " runs" +
      (known ? "" : " (reference)"),
  };
}
module.exports = { ...defaults, forAct };
