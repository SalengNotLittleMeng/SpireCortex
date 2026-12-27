import React from "react";
const labels = {
  damage: "输出",
  defense: "防御",
  startup: "启动",
  consistency: "稳定性",
  ceiling: "上限",
};
const notes = {
  primaryProblems: "主要缺陷",
  constructionNeeds: "构筑需求",
  potentialDirections: "发展方向",
  compensations: "端口补偿",
  strategicWarnings: "战略提醒",
  uncertainties: "不确定性",
};
const percent = (p) => (p == null ? "未知" : (p * 100).toFixed(1) + "%");
export default function DeckReport({ data: d }) {
  if (!d?.size || !d.coverage) return null;
  const m = d.prediction?.means;
  return (
    <section>
      {d.upgrades?.length > 0 && (
        <details>
          <summary>
            升级候选 · {d.upgrades.length} 张 · {d.upgrades[0].name}
          </summary>
          {d.upgrades.map((c) => (
            <article key={c.instanceId || c.id}>
              <b>{c.name}</b> · {c.benefits.join(" / ")}
              <div>{c.reason}</div>
              {c.note && <p>{c.note}</p>}
              {c.before && c.after && (
                <details>
                  <summary>
                    对照牌面{c.source === "derived" ? " · 推导文本" : ""}
                  </summary>
                  <p>当前　{c.before}</p>
                  <p>升级后　{c.after}</p>
                </details>
              )}
              {c.rationale && <p>{c.rationale}</p>}
            </article>
          ))}
          <small>升级差异来自静态知识库，以游戏内预览为准。</small>
        </details>
      )}
      {d.removal && (
        <details>
          <summary>
            删牌建议 · {d.removal.recommended?.name || "暂无明确目标"}
          </summary>
          <div>
            {d.removal.recommended?.reason || d.removal.preferenceReason}
          </div>
          {d.removal.sources.map((r, i) => (
            <div key={i}>
              {r.eventId || "变牌"} → {r.id} ·{" "}
              {r.source === "POSITIVE_EVENT" ? "正面事件白名单" : r.source}
            </div>
          ))}
          {d.removal.exceptions.map((r) => (
            <div key={r.instanceId}>
              优先删 {r.id} · {r.reason}
            </div>
          ))}
        </details>
      )}
      <small>
        卡组评估 ·{" "}
        {d.review
          ? d.cached
            ? "复用局内判断"
            : "DeepSeek 综合判断"
          : "本地指标"}
      </small>
      <h3>
        {d.size} 张牌 · 已升级 {d.upgraded} · 固定费用均值{" "}
        {d.averageCost?.toFixed(2) ?? "未知"}
      </h3>
      <p>
        已识别直接效果合计　伤害 {d.damage}　格挡 {d.block}　抽牌 {d.draw}
      </p>
      <p>随机抽 {d.sampleSize} 张，不计固有和额外抽取</p>
      <p>
        无攻击牌 {percent(d.noAttack)}　无已识别直接格挡{" "}
        {percent(d.noRecognizedBlock)}　至少两张高费牌（≥2）{" "}
        {percent(d.multipleHighCost)}
      </p>
      <p>预计净损血 · {d.prediction?.source || d.prediction?.reason}</p>
      {m && (
        <p>
          单体 {m.normal}　多目标 {m.group}　精英 {m.elite}　Boss {m.boss}
        </p>
      )}
      {d.warning && <p>{d.warning}</p>}
      {d.review && (
        <>
          {Object.entries(labels).map(([key, title]) => {
            const a = d.review.assessment[key];
            return (
              <article key={key}>
                <strong>
                  {title} · {a.status}
                </strong>
                <p>{[...a.evidence, ...a.concerns].join(" · ")}</p>
              </article>
            );
          })}
          {Object.entries(notes).map(
            ([k, title]) =>
              d.review[k].length > 0 && (
                <p key={k}>
                  <strong>{title}</strong>　{d.review[k].join(" · ")}
                </p>
              ),
          )}
        </>
      )}
      <details>
        <summary>
          效果识别 · 完整 {d.coverage.full || 0}　部分 {d.coverage.partial || 0}
          　未解析 {d.coverage.unresolved || 0}
        </summary>
        {d.cards.map((c, i) => (
          <article key={i}>
            {c.name || c.id} ×{c.count}　
            {c.description || JSON.stringify(c.effects)}
          </article>
        ))}
      </details>
    </section>
  );
}
