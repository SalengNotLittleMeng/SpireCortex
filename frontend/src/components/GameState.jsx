import React from "react";
import names from "../scenes";
export default function GameState({ studio }) {
  const { x = {} } = studio;
  const { state, context } = x;
  return (
    <section>
      <small>01　/　当前局面</small>
      <h2>{names[state?.scene] || state?.scene || "等待连接"}</h2>
      <p>
        生命 {state?.player.hp ?? "—"} / {state?.player.maxHp ?? "—"}　 金币{" "}
        {state?.player.gold ?? "—"}
      </p>
      <small>战略目标</small>
      <h3>{context?.goal}</h3>
      {state?.actions.map((a) => (
        <article key={a.id}>
          {a.label}
          <span>{a.id}</span>
        </article>
      ))}
    </section>
  );
}
