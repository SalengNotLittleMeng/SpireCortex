import React from "react";
const names = {
  HEALTH: "生命",
  POTION: "药水",
  DECK: "卡组",
  RELIC: "遗物",
  ROUTE: "路线",
  ECONOMY: "金币",
};
const actions = {
  KEEP: "维持计划",
  ADAPT: "局部调整",
  REVIEW: "专项复核",
  REPLAN: "调整战略",
};
const trends = {
  STABLE: "稳定",
  IMPROVING: "回升",
  DETERIORATING: "下降",
  VOLATILE: "波动",
};
export default function Situation({ data }) {
  if (!data?.channels || !Object.keys(data.channels).length) return null;
  const hp = data.channels.HEALTH;
  return (
    <section>
      <h3>局面变化与战略复核</h3>
      {hp && (
        <p>
          生命 {hp.current.hp} / {hp.current.max} ·{" "}
          {["正常", "警戒", "危险", "危急"][hp.current.tier]} ·{" "}
          {trends[hp.trend]}　上次复核基准 {hp.reviewBase.hp}　战略基准{" "}
          {hp.strategyBase.hp}
        </p>
      )}
      <small>
        优先级表示复核的紧迫程度，重复提醒会衰减。战斗损血按结算统计。
      </small>
      {Object.entries(data.channels)
        .sort((a, b) => b[1].priority - a[1].priority)
        .map(([key, c]) => (
          <details key={key}>
            <summary>
              {names[key]} ·{" "}
              {c.pending
                ? c.priority.toFixed(2) + " " + c.pending.reason
                : "暂无待复核变化"}{" "}
              {c.accepted && " · 已接受风险"}
            </summary>
            {c.accepted && (
              <p>
                {c.accepted.compensation} · 至第 {c.accepted.untilFloor}{" "}
                层，生命 ≤ {c.accepted.hpAtOrBelow} 提前复核
              </p>
            )}
            {!c.history.length && <small>尚无变化</small>}
            {c.history
              .slice()
              .reverse()
              .map((e, i) => (
                <p key={i}>
                  第 {e.floor} 层 · {e.reason}{" "}
                  {e.loss != null && e.from.hp + " → " + e.to.hp} · 基础{" "}
                  {e.base.toFixed(2)} · 重复 {e.repeats} 次 · 衰减系数 {e.decay}{" "}
                  · 最终 {e.priority} {e.major && " · 重大变化"} ·{" "}
                  {e.reviewed ? "已复核" : "未复核"}
                </p>
              ))}
          </details>
        ))}
      {data.reviews
        .slice()
        .reverse()
        .map((r, i) => (
          <p key={i}>
            第 {r.floor} 层 · {actions[r.action]} ·{" "}
            {r.categories.map((k) => names[k]).join("、")}　{r.reason}
            <br />
            <small>{r.reviewConditions.join(" · ")}</small>
          </p>
        ))}
    </section>
  );
}
