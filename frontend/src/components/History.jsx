import React from "react";
import names from "../scenes";
export default function History({ studio, send }) {
  const { busy, history = [] } = studio;

  return (
    <section>
      <small>03　/　快照回放</small>
      <p>选择记录，离线重算</p>
      <aside>
        {history.map((h) => (
          <button
            disabled={busy}
            key={h.id}
            onClick={() => send("replay", h.id)}
          >
            #{h.id}　{names[h.scene] || h.scene}
          </button>
        ))}
      </aside>
    </section>
  );
}
