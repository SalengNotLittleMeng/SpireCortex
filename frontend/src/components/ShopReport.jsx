import React from "react";
export default function ShopReport({ data }) {
  if (!data?.rounds?.length) return null;
  const labels = (ids) =>
    ids
      .map((id) => data.items.find((i) => i.actionId === id)?.name || id)
      .join(" + ");
  return (
    <section>
      <small>
        商店协商 · {data.rounds.length} 轮 · {data.gold} 金币 · 空药水槽{" "}
        {data.freeSlots ?? "未知"}
      </small>
      {data.selected ? (
        <p>
          {data.advisoryOnly ? "参考候选" : "最终计划"}　
          {labels(data.selected.ids)} · 花费 {data.selected.total} · 余{" "}
          {data.selected.remaining} 金币
          {data.selected.refresh ? " · 购买后刷新库存及价格" : ""}
        </p>
      ) : (
        <p>本步不购买</p>
      )}
      {data.rounds.map(
        (
          { request, plans, summary, error, rejected, opportunities, cached },
          i,
        ) => (
          <details key={i} open={i === data.rounds.length - 1}>
            <summary>
              第 {i + 1} 轮 · {request.objective || "调整购买条件"}
              {cached ? " · 已缓存" : ""}
            </summary>
            {request.feedback && <p>反馈　{request.feedback}</p>}
            <p>
              {request.required?.length
                ? "必选 " + labels(request.required) + " · "
                : ""}
              {request.excluded?.length
                ? "排除 " + labels(request.excluded) + " · "
                : ""}
              {request.requirePotion ? "需药水 · " : ""}预留{" "}
              {request.reserve ?? 0} 金币
              {request.maxCost != null ? " · 最高花费 " + request.maxCost : ""}
            </p>
            <p>{error || summary}</p>
            {opportunities?.map((note, j) => (
              <p key={j}>{note}</p>
            ))}
            {plans?.map((p, j) => (
              <article key={j}>
                <b>{labels(p.ids)}</b> · 花费 {p.total} · 余 {p.remaining}
                <div>{p.benefit}</div>
                <small>{p.risk}</small>
              </article>
            ))}
            {rejected?.length > 0 && <p>已排除　{rejected.join("、")}</p>}
          </details>
        ),
      )}
    </section>
  );
}
