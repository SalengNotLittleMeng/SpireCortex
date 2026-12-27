import React from "react";
import ActMap from "./ActMap";
import scenes from "../scenes";
import useDecisionLog from "../hooks/useDecisionLog";
const scene = {
  ...scenes,
  hand_select: "手牌选择",
  treasure: "宝箱",
  rest: "火堆",
  map: "地图选路",
};
const labels = {
  RouteDiscarded: "已忽略过期路线，保留当前选择",
  State: "读取局面",
  Decision: "提交建议",
  Validate: "校验选择",
  Fallback: "转为本地规则",
  Combat: "战斗建议",
  Event: "解析事件选项",
  Map: "规划路线",
  Deck: "分析卡组",
  Resources: "检查资源",
  Rest: "评估火堆",
  Candidates: "比较候选",
  DeckAssessment: "评估卡组机制",
  Batch: "联合分析",
  routes: "评估路线",
  compareEvent: "比较事件方案",
  compareRewards: "对比选牌与路线",
  reviewRewards: "评估卡牌机制",
  evaluateCards: "计算加牌影响",
  analyzeShop: "比较购物组合",
  simulate: "试算路线",
  event: "查询事件",
  shop: "查询商品",
  map: "读取地图",
  deck: "查询卡组",
  resources: "查询资源",
  history: "回顾对局",
  get_card: "查询卡牌",
  get_relic: "查询遗物",
};
const time = (t) => new Date(t).toLocaleTimeString("zh-CN", { hour12: false });
function nodeName(row) {
  return scene[row.scene] || row.scene;
}
function describe(e) {
  const o = e.output;
  if (e.error || o?.error) return e.error || o.error;
  if (e.name === "Fallback") return e.input?.error;
  if (e.name === "State") {
    const p = o?.state?.player;
    return [
      o?.state?.data?.title,
      p?.hp != null && "生命 " + p.hp + " / " + p.maxHp,
      p?.gold != null && p.gold + " 金币",
      p?.deck && p.deck.length + " 张牌",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (e.name === "模型")
    return (
      o?.summary ||
      o?.decision?.reason ||
      o?.calls
        ?.map((c) => c.purpose)
        .filter(Boolean)
        .join(" · ")
    );
  if (e.name === "Decision") return o?.pick?.label || "等待可用动作";
  if (e.name === "Deck" && o?.size) return o.size + " 张牌";
  if (e.name === "Candidates" && Array.isArray(o)) return o.length + " 个方案";
  if (o?.routes) return o.routes.length + " 条候选路线";
  if (o?.options && Array.isArray(o.options))
    return o.options
      .map((x) => x.label)
      .filter(Boolean)
      .join(" / ");
  return e.input?.purpose || o?.warning || o?.unavailable;
}
function Step({ entry: e, requests }) {
  const note = describe(e);
  return (
    <details className="step">
      <summary>
        <time>{time(e.at)}</time>
        <div>
          <strong>
            {e.name === "模型"
              ? "战略判断 · 第 " + e.input.round + " 轮"
              : labels[e.name] || e.name}
          </strong>
          {e.input.cached && " · 缓存"}
          {note && <p>{note}</p>}
        </div>
        <em data-status={e.status}>
          {e.status === "完成" ? e.ms + " ms" : e.status}
        </em>
      </summary>
      <pre>
        {JSON.stringify(
          {
            输入: e.input,
            输出: e.output,
            错误: e.error,
            模型请求: requests?.length ? requests : undefined,
          },
          null,
          2,
        )}
      </pre>
    </details>
  );
}
function Detail({ trace, studio }) {
  const entries = trace.events || [];
  const out = (name) => entries.find((e) => e.name === name)?.output;
  const state = out("State")?.state;
  const final = out("Decision");
  const saved =
    studio.x?.id === trace.snapshotId && trace.snapshotId != null
      ? studio.x.decision?.planning?.selected
      : null;
  const candidates = out("Candidates");
  const selected =
    saved ||
    final?.routeSelection ||
    (final?.profile?.routePath
      ? { path: final.profile.routePath }
      : Array.isArray(candidates)
        ? candidates.find((c) => c.actionId === final?.pick?.id)
        : null);
  const tokens =
    trace.requests?.reduce((sum, r) => sum + (r.usage?.total_tokens || 0), 0) ||
    final?.usage?.total_tokens;
  const map = state?.actMap;
  const active = trace.status === "运行中";
  return (
    <section className="nodeDetail">
      <div className="nodeMeta">
        <b>
          {state?.act != null ? "第 " + state.act + " 章 · " : ""}
          {trace.floor != null ? "第 " + trace.floor + " 层 · " : ""}
          {nodeName(trace)}
        </b>
        <time>
          {time(trace.at)}　
          {final?.policy === "route"
            ? "路线快速决策"
            : final?.policy === "llm"
              ? "DeepSeek"
              : final?.policy === "rule" && trace.policy === "llm"
                ? "AI 降级 · 本地规则"
                : trace.policy === "llm"
                  ? "DeepSeek 未出结论"
                  : "本地规则"}
          {final?.phase === "BOSS_REWARD"
            ? " · Boss 战后构筑"
            : final?.phase === "ACT_START_ANCIENT"
              ? " · 章节先古"
              : ""}
          {final?.deckReviewSource && " · 卡组 " + final.deckReviewSource}
          {trace.ms != null && " · " + (trace.ms / 1000).toFixed(1) + " 秒"}
          {tokens > 0 && " · " + tokens + " tokens"}
        </time>
      </div>
      <h2>
        {active
          ? "正在分析…"
          : trace.status !== "完成"
            ? trace.status
            : final?.pick?.label || "等待可选动作"}
      </h2>
      {trace.error && <p className="warn">{trace.error}</p>}
      {final?.removalNotice && <strong>{final.removalNotice}</strong>}
      {final?.reason && (
        <p className="why">
          {final.removalNotice
            ? final.reason.slice(final.removalNotice.length + 1)
            : final.reason}
        </p>
      )}
      {entries.some((e) => e.name === "Fallback") && (
        <p className="warn">
          {out("Fallback")?.shopCandidate
            ? "暂用商店候选，仅供参考"
            : "本次使用规则建议"}{" "}
          · {entries.find((e) => e.name === "Fallback")?.input?.error}
        </p>
      )}
      {map?.nodes?.length > 0 &&
        (trace.scene === "map" || selected?.path?.length > 0) && (
          <ActMap graph={map} selected={selected} />
        )}
      {trace.scene === "map" && !map?.nodes?.length && (
        <p>此节点未收到完整地图。</p>
      )}
      <h3>
        决策过程 <small>{entries.length} 步</small>
      </h3>
      {trace.requests?.length > 0 && (
        <details className="step">
          <summary>
            用量<div>模型调用 · {trace.requests.length} 次</div>
          </summary>
          {trace.requests.map((r, i) => (
            <p key={i}>
              {labels[r.agent] || r.agent} · {r.status} ·{" "}
              {r.usage?.total_tokens ?? "未知"} tokens · {r.ms ?? "—"} ms
              {r.retryCount > 0 && " · 重试 " + r.retryCount}
              {r.parseError && (
                <>
                  <br />
                  解析异常 · {r.parseError}
                  <br />
                  停止原因 · {r.finishReason || "未知"} · {r.repairResult}
                </>
              )}
            </p>
          ))}
        </details>
      )}
      {entries.map((e) => (
        <Step
          key={e.id}
          entry={e}
          requests={trace.requests?.filter((r) => r.step === e.id)}
        />
      ))}
    </section>
  );
}
export default function DecisionLog({ studio, send }) {
  const { rows, choice, select, trace, error, older, more } = useDecisionLog();
  const run = studio.x?.context?.runId;
  const [past, setPast] = React.useState(false);
  const current = rows.filter(
    (r) =>
      r.agent &&
      (r.runId === run ||
        studio.logLinks?.includes(r.runId) ||
        r.status === "运行中"),
  );
  const list = past
    ? rows.filter((r) => r.agent || r.status !== "完成")
    : current;
  const selected = list.find((r) => r.id === choice) || list[0];
  React.useEffect(() => {
    if (
      !past &&
      choice &&
      rows.length &&
      !rows.some(
        (r) =>
          r.id === choice &&
          (r.runId === run || studio.logLinks?.includes(r.runId)),
      )
    )
      select("");
  }, [run, choice, rows, past, select, studio.logLinks]);
  const rail = React.useRef(null);
  React.useEffect(() => {
    if (!choice && rail.current) rail.current.scrollTop = 0;
  }, [choice, selected?.id]);
  return (
    <>
      {studio.logResume != null && (
        <div>
          同种子上次记录到第 {studio.logResume} 层，当前进度更高。
          <button onClick={() => send("joinLogs", run)}>续接上次日志</button>
          <button onClick={() => send("separateLogs", run)}>独立记录</button>
        </div>
      )}
      {studio.x?.skipped && <p>当前 · {studio.x.skipped}，下方为历史决策</p>}
      {!past && !choice && studio.x?.forcedRoute && studio.x.state?.actMap && (
        <ActMap graph={studio.x.state.actMap} selected={studio.x.forcedRoute} />
      )}
      <div className="logTitle">
        <h1>决策日志</h1>
        <button
          onClick={() => {
            setPast(!past);
            select("");
          }}
        >
          {past ? "返回本局" : "历史记录"}
        </button>
        {past && more && <button onClick={older}>加载更早记录</button>}
        {choice && (
          <button
            className="go"
            onClick={() => {
              select("");
              setPast(false);
            }}
          >
            跟随最新
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!list.length ? (
        <section className="waiting">
          <div>◇</div>
          <h2>
            {studio.panel?.online ? "等待第一个决策节点" : "等待游戏连接"}
          </h2>
          <p>
            {studio.panel?.scene === "main_menu"
              ? "已连接主菜单，进入对局后自动记录。"
              : "游戏出现可选动作后，建议和过程会显示在这里。"}
          </p>
        </section>
      ) : (
        <div className="logGrid">
          <div className="rail" ref={rail}>
            {list.map((r) => (
              <button
                key={r.id}
                aria-pressed={r.id === selected?.id}
                onClick={() => select(r.id)}
              >
                <strong>
                  {r.floor != null ? "第 " + r.floor + " 层 · " : ""}
                  {nodeName(r)}
                </strong>
                <div>
                  <time>{time(r.at)}</time>
                  <em data-status={r.status}>{r.status}</em>
                </div>
              </button>
            ))}
          </div>
          {trace?.id === selected?.id ? (
            <Detail key={trace.id} trace={trace} studio={studio} />
          ) : (
            <section>正在读取节点…</section>
          )}
        </div>
      )}
    </>
  );
}
