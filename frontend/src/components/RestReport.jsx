import React from "react";
function risk(result) {
  if (!result) return "—";
  return (
    (100 * result.risk).toFixed(1) +
    "% · " +
    (result.survivorHp == null
      ? "无幸存样本"
      : result.survivorHp.toFixed(1) + " HP")
  );
}
export default function RestReport({ data }) {
  if (!data) return null;
  return (
    <section>
      <small>营火决策</small>
      {data.tent && <p>微型帐篷 · 可依次选择全部项目，每步重新确认</p>}
      {data.tent &&
        data.plans.map((p, i) => (
          <div key={i}>
            {data.paths[i]?.category}{" "}
            {p.sequence
              .map((id) => data.choices.find((c) => c.actionId === id)?.name)
              .join(" → ")}
          </div>
        ))}
      {data.choices.map((c) => (
        <article key={c.actionId}>
          <b>{c.name}</b>
          {c.kind === "rest" && c.heal != null
            ? " · " +
              (c.estimated ? "预计" : "有效") +
              "恢复 " +
              c.heal +
              " → " +
              c.afterHp +
              " HP"
            : null}
          {c.kind === "smith" && data.upgrades.length
            ? " · 首选 " + data.upgrades[0].name
            : null}
          {c.note}
          {c.benefit && <p>{c.benefit}</p>}
          {c.kind === "special" && !c.benefit && <p>{c.description}</p>}
        </article>
      ))}
      {data.paths.length > 0 && (
        <>
          <p>模拟死亡占比 · 幸存平均剩余生命</p>
          {data.paths.map((p) => (
            <article key={p.index}>
              <b>
                {p.category} · {p.steps} 步 · {p.until}
              </b>
              <div>当前卡组　{risk(p.base)}</div>
              {p.healed && <div>休息后　　{risk(p.healed)}</div>}
            </article>
          ))}
        </>
      )}
      {data.warnings.map((w) => (
        <p key={w}>{w}</p>
      ))}
    </section>
  );
}
