const config = require("../parameters");
/**
 * floor 为本章地图行号，起点 0。基准只作为分母，不按楼层给玩家发放成长。
 * 数据行示例 {gameVersion,character,ascension,act,floor,mean,sampleSize,source}。
 */
function getBaseline(query, rows = config.cohorts) {
  const row = rows.find(
    (r) =>
      ["gameVersion", "character", "ascension", "act", "floor"].every(
        (k) => query[k] != null && query[k] === r[k],
      ) &&
      Number.isFinite(r.mean) &&
      r.mean > 0,
  );
  return (
    row || {
      mean:
        1 +
        config.baseGrowth * ((query.act - 1) * config.actRows + query.floor),
      source: "heuristic",
      sampleSize: 0,
    }
  );
}
module.exports = { getBaseline };
