import Knowledge from "../components/Knowledge";
import TraceCenter from "../components/TraceCenter";
import PowerLab from "../components/PowerLab";
import ActMap from "../components/ActMap";
import Situation from "../components/Situation";
import Planning from "../components/Planning";
import Telemetry from "../components/Telemetry";
import React from "react";

import GameState from "../components/GameState";
import Recommendation from "../components/Recommendation";
import History from "../components/History";
export default function Diagnostics({ studio, message, send, back }) {
  const { x = {}, mode, live, busy, policy } = studio;
  return (
    <main>
      <header>
        <button onClick={back}>← 返回决策日志</button>
        <span>
          {x.replay ? "历史快照" : live ? "真实游戏" : "离线演示"}　·　
          {busy ? "分析中" : mode}
        </span>
        <button onClick={() => send("pause")}>Ⅱ 暂停</button>
      </header>
      <nav style={{ marginTop: 18 }}>
        <button
          role="switch"
          aria-checked={!!studio.modelEnabled}
          className={studio.modelEnabled ? "go" : ""}
          onClick={() => {
            if (studio.modelEnabled) send("modelOff");
            else if (
              confirm(
                "允许本次服务运行期间调用付费模型？选择 DeepSeek 后，新局面和手动重算会发送数据并计费。",
              )
            )
              send("modelOn");
          }}
        >
          模型调用 · {studio.modelEnabled ? "已开启" : "已关闭"}
        </button>
        <small>
          {studio.modelEnabled
            ? "允许付费调用 · 刷新不会重算"
            : "本地调试 · 禁止调用模型 API"}
        </small>
      </nav>
      <Telemetry studio={studio} send={send} />
      <h1>决策工作台</h1>
      {studio.shopPause && (
        <section role="status">
          <small>商店 · 自由购物中</small>
          <h2>商店推理已暂停</h2>
          <p>{studio.shopPause}。仍在同步游戏状态，离店后自动解除本次暂停。</p>
          <button
            className="go"
            disabled={busy || (studio.readOnly && !studio.panel?.online)}
            onClick={() => send("resumeShop")}
          >
            按当前情况继续推理
          </button>
        </section>
      )}
      <nav>
        {[
          ["mock", "重置演示"],
          ["live", "旧版桥接"],
          ["analyze", "重新分析"],
        ].map(([op, label]) => (
          <button
            key={op}
            disabled={busy || (op === "analyze" && !!studio.shopPause)}
            onClick={() => send(op)}
          >
            {label}
          </button>
        ))}
        <select
          disabled={busy}
          value={policy}
          onChange={(e) => send("analyze", x.id, e.target.value)}
        >
          <option value="rule">本地规则</option>
          <option disabled={!studio.modelEnabled} value="llm">
            DeepSeek Flash
          </option>
        </select>
      </nav>
      {(message || studio.error) && <p>{message || studio.error}</p>}
      <Knowledge snapshotId={x.id} />
      <TraceCenter studio={studio} send={send} />
      <ActMap
        graph={x.state?.actMap}
        selected={x.decision?.planning?.selected}
      />
      <PowerLab key={x.id} snapshot={x} />
      <Situation data={x.situationAfter ?? x.context?.situation} />{" "}
      <Planning plan={x.decision?.planning} />{" "}
      <div className="grid">
        <GameState studio={studio} />
        <Recommendation studio={studio} send={send} />
        <History studio={studio} send={send} />
      </div>
      <details>
        <summary>调试数据　/　状态、战略与指令</summary>
        <pre>{JSON.stringify(x, null, 2)}</pre>
      </details>
    </main>
  );
}
