import React from "react";
const labels = {
  damage: "直接伤害",
  block: "直接格挡",
  weakSources: "虚弱来源",
  draw: "抽牌",
  averageCost: "平均费用",
  multipleHighCost: "多张高费",
  noAttack: "无攻击",
  noRecognizedBlock: "无直接格挡",
  noDrawSource: "无直接抽牌来源",
  fixedPowerCost: "能力牌总费用",
  innate: "固有",
};
function value(k, n) {
  if (n == null) return "未知";
  return /^(multiple|no[A-Z])/.test(k)
    ? (100 * n).toFixed(1) + "%"
    : Number(n.toFixed(2));
}
function Review({ title, value }) {
  if (!value) return null;
  return (
    <article>
      <b>{title}</b>
      <p>即时影响 · {value.immediate}</p>
      <p>长期收益 · {value.longTerm}</p>
      <p>生效条件 · {value.condition}</p>
      <p>跳过取舍 · {value.skip}</p>
    </article>
  );
}
export default function CardImpact({ data }) {
  if (!data) return null;
  if (data.unavailable) return <p>{data.unavailable}</p>;
  return (
    <section>
      <small>获得卡牌 · 当前 {data.base.size} 张</small>
      <p>
        数值为整副牌的可识别效果。起手按均匀抽取至多 5
        张估算，不计固有和额外抽牌。
      </p>
      {data.reviewWarning && <p>{data.reviewWarning}</p>}
      {data.rows.map((row) => {
        const c = row.cards[0];
        if (row.skip)
          return <article key={row.actionId}>跳过 · 保持当前卡组</article>;
        return (
          <details key={row.actionId}>
            <summary>
              {c.name} · {c.cost} 费
              {row.gold != null ? " · " + row.gold + " 金币" : ""}
              {c.copies != null ? " · 已有 " + c.copies + " 张" : ""}
              {row.reviewDirection ? " · 复核构筑方向" : ""}
              {row.source && " · " + row.source}
              {row.scenario && " · 已按局面复核"}
            </summary>
            <Review title="构筑评估" value={row.review} />
            <Review title="本次局面" value={row.scenario} />
            <p>
              {c.description || "缺少牌面"} {c.keywords.join(" · ")}
            </p>
            {Object.keys(labels)
              .filter((k) => Object.hasOwn(row.delta, k))
              .map((k) => (
                <div key={k}>
                  {labels[k]}　{value(k, data.base[k])} →{" "}
                  {value(k, row.after[k])}
                </div>
              ))}
            {row.conditions.map((x) => (
              <p key={x.name}>
                {x.name} · {x.status}　
                {[...x.existing, ...x.addedSources, ...x.potions].join("、")}
              </p>
            ))}
            {c.upgrade && <p>升级变化　{c.upgrade}</p>}
            {c.note && <p>{c.note}</p>}
            <small>{row.warnings.join(" · ")}</small>
          </details>
        );
      })}
    </section>
  );
}
