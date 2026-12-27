import React from "react";
import names from "../scenes";
export default function Telemetry({ studio, send }) {
  const { panel = {}, logs = [], readOnly, busy } = studio;
  const [archive, setArchive] = React.useState([]);
  const [finished, finish] = React.useState(false);
  const [problem, warn] = React.useState("");
  const items = [
    ...new Map([...logs, ...archive].map((r) => [r.id ?? r.time, r])).values(),
  ];
  async function older() {
    try {
      const r = await fetch("/api/logs?before=" + items.at(-1).id);
      if (!r.ok) throw Error();
      const page = await r.json();
      setArchive([...items, ...page]);
      finish(page.length < 100);
      warn("");
    } catch {
      warn("读取失败，请重试");
    }
  }
  const value = (n) => n ?? "—";
  return (
    <div className="telemetry">
      <section>
        <small>STEAM　/　游戏面板</small>
        <h2>
          {panel.online ? "● 在线" : "○ 等待游戏"}　{readOnly ? "只读提示" : ""}
        </h2>
        <p>
          {panel.lastSeen
            ? "最近心跳 " + new Date(panel.lastSeen).toLocaleTimeString()
            : "启动游戏并启用 SpireStudio"}
        </p>
        <button
          className="go"
          disabled={busy || !panel.online || !studio.modelEnabled}
          onClick={() => send("panel", undefined, "llm")}
        >
          接入面板 · DeepSeek
        </button>
        <button
          disabled={busy || !panel.online}
          onClick={() => send("panel", undefined, "rule")}
        >
          本地规则
        </button>
        <p>DeepSeek 会将当前单人局面发送给模型服务并按用量计费。</p>
      </section>
      <section>
        <small>RUN　/　游戏进展</small>
        <h2>{names[panel.scene] || panel.scene || "等待对局"}</h2>
        <p>
          章节 {value(panel.act)}　楼层 {value(panel.floor)}　回合{" "}
          {value(panel.round)}
        </p>
        <p>
          生命 {value(panel.hp)} / {value(panel.maxHp)}　局面 #{panel.revision}
        </p>
      </section>
      <section>
        <small>AGENT　/　运行日志</small>
        <aside>
          {items.map(({ time, text }, i) => (
            <article key={time + i}>
              {new Date(time).toLocaleString()}　{text}
            </article>
          ))}
          {items.length >= 100 && !finished && (
            <button onClick={older}>加载更早日志</button>
          )}
          {problem}
        </aside>
      </section>
    </div>
  );
}
