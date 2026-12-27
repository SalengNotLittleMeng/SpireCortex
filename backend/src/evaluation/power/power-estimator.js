const { dimensions, encounters, uncertainty } = require("../parameters");
const { getBaseline } = require("./baseline-model");
function check(value, min, max) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw Error("战力参数超出范围");
  return value;
}
/**
 * overall 和各维度都是相对当层基准的倍率。缺失维度继承 overall。
 * confidence 表示信任权重，不能当作概率。完全未知时回归 1。
 * 预先计算几何平均，避免在每条模拟轨迹中反复进行对数运算。
 */
function evaluate(query, input = {}) {
  const overall = check(input.overall ?? 1, 0.1, 5);
  const confidence = check(
    input.confidence ?? (input.overall != null || input.dimensions ? 1 : 0),
    0,
    1,
  );
  const baseline = getBaseline(query);
  const values = dimensions.map(
    (k) =>
      1 + confidence * (check(input.dimensions?.[k] ?? overall, 0.1, 5) - 1),
  );
  const effective = {};
  for (const [kind, [, weights]] of Object.entries(encounters)) {
    effective[kind] =
      baseline.mean *
      Math.exp(values.reduce((sum, v, i) => sum + weights[i] * Math.log(v), 0));
  }
  return {
    source: input.source || "baseline",
    overall,
    confidence,
    baseline,
    effective,
    dimensions: Object.fromEntries(dimensions.map((k, i) => [k, values[i]])),
    relative: 1 + confidence * (overall - 1),
    std: check(input.uncertainty?.std ?? uncertainty * (1 - confidence), 0, 1),
  };
}
module.exports = { evaluate };
