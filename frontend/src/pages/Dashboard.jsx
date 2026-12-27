import React from "react";
import DecisionLog from "../components/DecisionLog";
import Diagnostics from "./Diagnostics";
import { useStudio } from "../hooks/useStudio";
export default function Dashboard() {
  const session = useStudio();
  const { studio, send, message } = session;
  const [debug, setDebug] = React.useState(false);
  const { panel = {}, mode, busy, modelEnabled, policy, readOnly } = studio;
  if (debug) return <Diagnostics {...session} back={() => setDebug(false)} />;
  const paused = mode === "暂停";
  const { selected, requesting } = studio.modelStatus || {};
  const connected = readOnly && panel.online;
  const ready =
    selected && connected && !paused && !studio.shopPause && !studio.error;
  const decision = studio.x?.decision;
  const fallback =
    decision &&
    decision.policy === "rule" &&
    studio.x.requestedPolicy === "llm";
  const status = studio.disconnected
    ? "连接中断 · 状态未知"
    : !mode
      ? "正在读取状态"
      : !modelEnabled
        ? "AI 未开启 · 仅本地规则"
        : !selected
          ? "已允许调用 · 仍在使用规则"
          : !connected
            ? "DeepSeek 已选 · 未连接游戏"
            : paused || studio.shopPause
              ? "DeepSeek 已暂停"
              : studio.error
                ? "DeepSeek 异常"
                : requesting
                  ? "DeepSeek 请求中"
                  : "DeepSeek 已开启";
  const detail = studio.disconnected
    ? "等待工作台恢复"
    : !connected
      ? "请先连接游戏"
      : fallback
        ? "本次 AI 未完成，显示规则或候选建议"
        : requesting
          ? "正在等待模型返回"
          : busy
            ? "正在分析新局面"
            : decision
              ? decision.policy === "route"
                ? decision.reason
                : decision.policy === "llm"
                  ? "本次建议来自 DeepSeek"
                  : "本次建议来自本地规则"
              : studio.x?.skipped || "等待下一个决策节点";
  return (
    <main className="journal">
      <header>
        <b>◈　SPIRE / AI</b>
        <span>
          {studio.disconnected
            ? "工作台离线"
            : panel.online
              ? readOnly
                ? "● 游戏已连接"
                : "○ 等待接入"
              : "○ 游戏离线"}
          　·　
          {paused
            ? "已暂停"
            : busy
              ? "分析中"
              : policy === "llm" && modelEnabled
                ? "DeepSeek 提示"
                : "本地规则"}
        </span>
        {panel.online && !readOnly && (
          <button
            className="go"
            disabled={busy}
            onClick={() =>
              send("panel", undefined, modelEnabled ? "llm" : "rule")
            }
          >
            接入游戏
          </button>
        )}
        {readOnly && (
          <button
            disabled={paused && (busy || !panel.online)}
            onClick={() => send(paused ? "analyze" : "pause")}
          >
            {paused ? "恢复提示" : "暂停"}
          </button>
        )}
        {modelEnabled && (
          <button onClick={() => send("modelOff")}>关闭模型</button>
        )}
        <button onClick={() => setDebug(true)}>调试</button>
      </header>
      <div
        className="modelBanner"
        data-ready={!!ready && !fallback && !studio.disconnected}
        role="status"
      >
        <strong>{status}</strong>
        <span>{detail}</span>
        {connected && !selected && !studio.disconnected && (
          <button
            className="go"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  "启用 DeepSeek？从下一个决策节点开始发送游戏数据并按用量计费。当前建议不会重算。",
                )
              )
                send("modelOn", undefined, "llm");
            }}
          >
            启用 DeepSeek
          </button>
        )}
      </div>
      {(message || studio.error) && (
        <p role="alert">{message || studio.error}</p>
      )}
      {studio.shopPause && (
        <nav>
          <p>商店推理已暂停，离店后自动恢复。</p>
          <button
            className="go"
            disabled={busy || !panel.online}
            onClick={() => send("resumeShop")}
          >
            按当前情况继续推理
          </button>
        </nav>
      )}
      <DecisionLog studio={studio} send={send} />
    </main>
  );
}
