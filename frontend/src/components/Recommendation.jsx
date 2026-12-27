import React from "react";

export default function Recommendation({ studio, send }) {
  const { x = {}, mode, live, busy } = studio;
  const { state, decision } = x;
  if (studio.shopPause)
    return (
      <section className="focus">
        <small>商店 · 暂停推理</small>
        <h2>等待玩家购物</h2>
        <p>当前不生成购买建议。</p>
      </section>
    );
  return (
    <section className="focus">
      <small>02　/　{state?.agent} Agent</small>
      <h2>
        {studio.readOnly &&
        (!studio.panel.online || studio.panel.revision !== x.revision)
          ? "等待同步"
          : decision?.pick.label || "等待下一步"}
      </h2>
      <p>
        {studio.readOnly &&
        (!studio.panel.online || studio.panel.revision !== x.revision)
          ? ""
          : decision?.reason || "暂无支持的动作，已暂停。"}
      </p>
      {decision?.ranked.map((a) => (
        <article key={a.id}>
          {a.label}
          {a.score != null && <span>{a.score} 分</span>}
        </article>
      ))}
      <p>
        {decision?.policy === "llm" ? "模型建议" : "本地规则评分"}　·　决策{" "}
        {decision?.ms ?? 0} ms
      </p>
      {!studio.readOnly && !x.replay && (
        <nav>
          {[
            ["step", "执行一步"],
            ["start", "自动运行"],
          ].map(([op, label]) => (
            <button
              className="go"
              disabled={
                busy ||
                !decision ||
                mode === "自动" ||
                (op === "step" && mode === "暂停")
              }
              key={op}
              onClick={() => {
                if (
                  !live ||
                  op === "step" ||
                  confirm("将连续操作真实游戏，直到暂停或异常。")
                )
                  send(op);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
      )}
    </section>
  );
}
