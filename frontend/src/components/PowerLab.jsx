import React, { useState } from "react";
const labels = {
  singleTarget: "单体",
  aoe: "群攻",
  defense: "防御",
  scaling: "成长",
  burst: "爆发",
  consistency: "稳定",
  sustain: "续航",
  acceleration: "启动",
};
const defaults = { overall: 1, confidence: 1, dimensions: {} };
export default function PowerLab({ snapshot }) {
  const [profile, set] = useState(defaults),
    [preview, show] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const report = preview || snapshot.decision?.planning?.reports?.Map?.data;
  if (!report?.simulation) return null;
  const { samples, seed, version, profile: applied } = report.simulation;
  async function simulate() {
    wait(true);
    fail("");
    try {
      const response = await fetch("/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: snapshot.id, profile }),
      });
      const result = await response.json();
      if (!response.ok || !result?.simulation)
        throw Error(result?.error || "没有可用路线");
      show(result);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <section style={{ marginTop: 18 }}>
      <small>
        战力实验室　/　{preview ? "手动试算" : "当前决策"} · {version}
      </small>
      <p>{report.simulation.forecast || report.predictionFallback}</p>
      {report.simulation.expectedLoss && (
        <p>
          预计净损血（当前卡组） · 普通单体{" "}
          {report.simulation.expectedLoss.normal} · 多目标{" "}
          {report.simulation.expectedLoss.group} · 精英{" "}
          {report.simulation.expectedLoss.elite} · Boss{" "}
          {report.simulation.expectedLoss.boss}
        </p>
      )}
      <h2>
        {report.simulation.forecast
          ? "按章估算"
          : "相对战力 " + applied.relative.toFixed(2) + " ×"}
        　·　每条路线 {samples} 次
      </h2>
      <p>
        来源 {applied.source}　
        {!report.simulation.forecast &&
          "可信权重 " + Math.round(applied.confidence * 100) + "%"}
        　楼层基准 {applied.baseline.mean.toFixed(2)}　随机种子 {seed}
      </p>
      {report.routes.map(({ category, type, projection: p }) => (
        <article key={category}>
          <strong>
            {category}　{type}
          </strong>
          <p>
            模拟死亡 {(100 * p.risk).toFixed(1)}%　最低生命 P10 {p.p10}
            　幸存终局生命 {p.finalHp ?? "—"}　幸存战力增量 {p.gain ?? "—"}
            　幸存金币 {p.gold ?? "—"}
          </p>
        </article>
      ))}
      <p>
        路线参数来自 {report.simulation.parameterSource || "历史配置"}
        。reference 表示游戏版本未知，heuristic
        表示使用假设。战力成长与评分仍为估计。试算只更新本面板，不调用模型或改变游戏建议。
      </p>
      <details>
        <summary>调整战力并试算</summary>
        <div className="telemetry">
          {Object.entries({
            overall: "综合倍率",
            confidence: "可信权重",
            ...labels,
          }).map(([k, title]) => {
            const v = profile[k] ?? profile.dimensions[k] ?? profile.overall;
            return (
              <label key={k}>
                {title}　{v.toFixed(2)}{" "}
                <input
                  disabled={busy}
                  type="range"
                  min={k === "confidence" ? 0 : 0.2}
                  max={k === "confidence" ? 1 : 3}
                  step=".05"
                  value={v}
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    set(
                      labels[k]
                        ? {
                            ...profile,
                            dimensions: { ...profile.dimensions, [k]: value },
                          }
                        : { ...profile, [k]: value },
                    );
                  }}
                />
              </label>
            );
          })}
        </div>
        <button disabled={busy} onClick={simulate}>
          重新模拟路线
        </button>
        <button
          disabled={busy}
          onClick={() => {
            set(defaults);
            show(null);
            fail("");
          }}
        >
          恢复当前决策
        </button>
        {error}
      </details>
    </section>
  );
}
