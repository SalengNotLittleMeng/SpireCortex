import EventReport from "./EventReport";
import StrategyProfile from "./StrategyProfile";
import CardImpact from "./CardImpact";
import ShopReport from "./ShopReport";
import RestReport from "./RestReport";
import DeckReport from "./DeckReport";
import React from "react";
function Comparison({ data }) {
  if (!data) return null;
  if (data.unavailable) return <p>{data.unavailable}</p>;
  return (
    <section>
      <h3>选牌与路线</h3>
      <p>{data.choices.map((c) => c.label).join(" / ")}</p>
      {data.shared && (
        <p>{data.reason}，所有选择共用路线估计，无法量化单卡收益。</p>
      )}
      {data.groups.map((group) => (
        <div key={group.candidateId || "shared"}>
          <small>
            {data.choices.find((c) => c.actionId === group.candidateId)
              ?.label || "共同基准"}{" "}
            · {group.source}
            {group.limited && " · 部分路径"}
          </small>
          {group.expectedLoss && (
            <p>
              预计净损血 · 普通单体 {group.expectedLoss.normal} · 多目标{" "}
              {group.expectedLoss.group} · 精英 {group.expectedLoss.elite} ·
              Boss {group.expectedLoss.boss}
            </p>
          )}
          {!group.routes.length && <p>暂无完整路径</p>}
          {group.routes.map((r) => (
            <article key={r.path.join(",")}>
              {r.category} {r.type}
              {r.projection && (
                <>
                  {" "}
                  · 前{r.projection.nearSteps}步死亡占比{" "}
                  {(100 * r.projection.nearRisk).toFixed(1)}% · 全程模拟死亡占比{" "}
                  {(100 * r.projection.risk).toFixed(1)}% · 幸存平均剩余生命{" "}
                  {r.projection.finalHp ?? "—"}
                </>
              )}
            </article>
          ))}
        </div>
      ))}
    </section>
  );
}
export default function Planning({ plan }) {
  if (!plan) return null;
  if (plan.engine === "ShopFallback")
    return <ShopReport data={plan.reports.Shop.data} />;
  if (plan.profile)
    return (
      <>
        <StrategyProfile profile={plan.profile} />
        <ShopReport data={plan.reports?.Shop?.data} />
        <RestReport data={plan.reports?.Rest?.data} />
        <EventReport
          data={plan.reports?.Event?.data}
          selected={plan.selected?.actionId}
        />
        <CardImpact data={plan.reports?.CardImpact?.data} />
        <DeckReport data={plan.reports?.Deck?.data} />
        <Comparison data={plan.comparison} />
      </>
    );
  return (
    <section style={{ marginTop: 18 }}>
      <small>DEEP AGENTS　/　联合战略</small>
      <h2>{plan.goal}</h2>
      <RestReport data={plan.reports?.Rest?.data} />
      <EventReport
        data={plan.reports?.Event?.data}
        selected={plan.selected?.actionId}
      />
      <CardImpact data={plan.reports?.CardImpact?.data} />
      <DeckReport data={plan.reports?.Deck?.data} />
      <Comparison data={plan.comparison} />
      <p>
        {plan.tentative
          ? "暂定 · 未获取可见路线，进入地图后重新评估"
          : plan.reports.Map.data.count
            ? "本章 " +
              plan.reports.Map.data.nodeCount +
              " 个节点 · " +
              (plan.reports.Map.data.limited ? "至少 " : "") +
              plan.reports.Map.data.count +
              " 条路线 · " +
              plan.reports.Map.data.routes.length +
              " 条代表路线"
            : "仅评估当前可见的下一节点"}
        　·　规则分不是胜率
      </p>
      {Object.values(plan.reports).map((r) => (
        <details key={r.name}>
          <summary>
            {r.name} Agent · {r.ms} ms
          </summary>
          <pre>{JSON.stringify(r.data, null, 2)}</pre>
        </details>
      ))}
      <h3>候选方案 · {plan.scenarios.length}</h3>
      {plan.scenarios.map((s) => (
        <article key={s.scenarioId}>
          <span>{s.score} 分</span>
          {s.scenarioId === plan.selected.scenarioId ? "✓ 推荐　" : ""}
          {s.label}　/　{s.route}　{s.reasons.join(" · ")}
        </article>
      ))}
    </section>
  );
}
