const { encounters } = require("./parameters");

// 将来由本地适配器实现 predictBatch(states)，按输入顺序返回
// { version, damage: { normal: { quantiles: [...] }, group, elite, boss } }。
// 分位数应按升序排列，已计入当前卡组和药水，不能再次叠加战力倍率。
function valid(row) {
  return (
    typeof row?.version === "string" &&
    row.version.length > 0 &&
    Object.keys(encounters).every((kind) => {
      const q = row.damage?.[kind]?.quantiles;
      return (
        Array.isArray(q) &&
        q.length >= 2 &&
        Array.from(q).every(
          (v, i) => Number.isFinite(v) && v >= 0 && (!i || v >= q[i - 1]),
        )
      );
    })
  );
}

async function forecastBatch(states, provider = null) {
  if (!provider) return { reason: "未接入战斗预测模型" };
  try {
    if (provider.supports && !states.every((s) => provider.supports(s)))
      return {
        reason:
          "实验模型已关闭或与当前局面不匹配（仅单人猎手 A0–A10 v0.113.1，需新版模组）",
      };
    const rows = await provider.predictBatch(structuredClone(states));
    // 缺一项就整批回退，避免拿模型结果和社区基准做选牌差值。
    if (
      Array.isArray(rows) &&
      rows.length === states.length &&
      Array.from(rows).every(
        (row) => valid(row) && row.version === rows[0].version,
      )
    )
      return { rows };
  } catch {
    return { reason: "战斗预测服务不可用" };
  }
  return { reason: "预测数据不完整或版本不一致" };
}
module.exports = { forecastBatch };
