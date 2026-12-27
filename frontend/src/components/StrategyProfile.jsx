import React from "react";
const status = { PENDING: "待验证", CONFIRMED: "已确认", REJECTED: "已否定" };
export default function StrategyProfile({ profile }) {
  const { strategy: s, monitoring: m, version, routeLabel } = profile;
  return (
    <section style={{ marginTop: 18 }}>
      <small>战略档案　/　V{version}　·　最大化本局通关概率</small>
      <h2>{s.currentObjective}</h2>
      <p>有效条件　{s.validUntil}</p>
      <div className="grid">
        <div>
          <small>卡组目标</small>
          <p>
            当前问题　
            {(s.deck.currentProblems ?? s.deck.weaknesses)?.join("、") ||
              "尚未识别"}
          </p>
          <p>
            优先补强　
            {(s.deck.developmentPriorities ?? s.deck.priorities)?.join("、") ||
              "未指定"}
          </p>
          <p>
            可接受取舍　{s.deck.acceptableTradeoffs?.join("、") || "未指定"}
          </p>
        </div>
        <div>
          <small>路线与风险</small>
          <h3>{routeLabel || "未锁定具体路线"}</h3>
          <p>{s.route.milestone}</p>
          <p>{s.risk}</p>
        </div>
        <div>
          <small>资源使用</small>
          <h3>金币预留　{s.resources.goldReserve ?? "未指定"}</h3>
          <p>{s.resources.hp}</p>
          <p>{s.resources.potions}</p>
        </div>
      </div>
      {s.deck.assessment && (
        <>
          <h3>五端口评估</h3>
          {Object.entries({
            damage: "输出",
            defense: "防御",
            startup: "启动速度",
            consistency: "稳定性",
            ceiling: "上限",
          }).map(([key, label]) => {
            const item = s.deck.assessment[key];
            return (
              <article key={key}>
                <strong>
                  {label}　·　{item.status}
                </strong>
                <p>
                  依据　{item.evidence.join("；") || "暂无"}
                  <br />
                  疑点　{item.concerns.join("；") || "暂无"}
                </p>
              </article>
            );
          })}
        </>
      )}
      <h3>假设与验证</h3>
      {m.hypotheses.length === 0 && <p>暂无待验证假设</p>}
      {m.hypotheses.map((h, i) => (
        <article key={i}>
          <span>{status[h.status]}</span>
          {h.claim}
          <p>{h.evidence}</p>
        </article>
      ))}
      <small>重新评估条件</small>
      <p>{m.reviewConditions.join(" · ")}</p>
    </section>
  );
}
