import React, { useEffect, useState } from "react";
const labels = {
  Validate: "校验战略档案",
  map: "查询地图",
  stats: "社区统计",
  Batch: "联合分析批次",
  State: "局面与对局记忆",
  Decision: "最终建议",
  Fallback: "降级到本地规则",
  Map: "路线分析",
  Deck: "卡组分析",
  Event: "事件分析",
  Resources: "资源分析",
  history: "查询近期历史",
  simulate: "假设路线模拟",
  deck: "查询卡组战力",
  shop: "查询商品",
  routes: "查询路线",
  resources: "查询资源",
  event: "查询事件",
  Candidates: "候选方案比较",
  Combat: "战斗决策",
};
const time = (t) => new Date(t).toLocaleTimeString();
export default function TraceCenter({ studio, send }) {
  const [rows, list] = useState([]),
    [selected, select] = useState(""),
    [trace, show] = useState(null),
    [online, setOnline] = useState(false),
    [filter, setFilter] = useState("");
  useEffect(() => {
    let seq = 0,
      closed = false;
    async function update() {
      const n = ++seq;
      try {
        const data = await fetch("/api/traces").then((r) => r.json());
        const id = selected || data[0]?.id;
        const detail =
          id && (await fetch("/api/traces/" + id).then((r) => r.json()));
        if (!closed && n === seq) {
          list(data);
          show(detail);
          setOnline(true);
        }
      } catch {
        if (!closed) setOnline(false);
      }
    }
    const events = new globalThis.EventSource("/api/events");
    events.onopen = update;
    events.onmessage = update;
    events.onerror = () => setOnline(false);
    update();
    return () => {
      closed = true;
      events.close();
    };
  }, [selected]);
  const entries = trace?.events || [];
  const current = entries.find((e) => e.name === "State")?.output;
  const final = entries.find((e) => e.name === "Decision")?.output;
  const models = entries.filter((e) => e.name === "模型");
  const usage =
    final?.usage?.total_tokens ||
    models.reduce((n, e) => n + (e.output?.usage?.total_tokens || 0), 0);
  return (
    <section className="traceCenter">
      <nav>
        <small>STRATEGY　/　执行追踪</small>
        <strong>{online ? "● 已同步" : "重新连接中"}</strong>
        <button onClick={() => select("")} className={!selected ? "go" : ""}>
          跟随最新
        </button>
        <select
          value={studio.traceMode || "run"}
          onChange={(e) => send("traceMode", e.target.value)}
        >
          <option value="run">连续运行</option>
          <option value="step">工具断点</option>
          <option value="round">模型断点</option>
          <option value="pause">下一步暂停</option>
        </select>
        {rows[0]?.status === "运行中" && (
          <button
            onClick={() =>
              send("traceMode", studio.traceMode === "round" ? "round" : "step")
            }
          >
            继续一步
          </button>
        )}
        {trace && (
          <a href={"/api/traces/" + trace.id} download={trace.id + ".json"}>
            导出 JSON
          </a>
        )}
      </nav>
      <div className="traceGrid">
        <div>
          <h3>决策历史</h3>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">全部场景</option>
            {[...new Set(rows.map((r) => r.scene))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <aside>
            {rows
              .filter((r) => !filter || r.scene === filter)
              .map((r) => (
                <button
                  key={r.id}
                  className={trace?.id === r.id ? "go" : ""}
                  onClick={() => select(r.id)}
                >
                  {time(r.at)} · {r.agent || r.scene}
                  <br />
                  {r.floor ?? "—"} 层 · {r.status}
                </button>
              ))}
          </aside>
        </div>
        <div>
          <h3>
            {trace?.trigger || "等待决策"} · {trace?.policy}
          </h3>
          <p>
            {trace?.waiting
              ? "等待放行 · " + (labels[trace.waiting] || trace.waiting)
              : trace?.status}
            　{trace?.ms ?? "—"} ms　{models.length} 轮　{usage} tokens
          </p>
          {trace?.error && <p>{trace.error}</p>}
          {entries.map((e) => (
            <details
              key={trace.id + e.id}
              style={{ marginLeft: typeof e.parent === "number" ? 16 : 0 }}
            >
              <summary>
                <span>{e.ms != null ? e.ms + " ms" : e.status}</span>
                {e.id}　{labels[e.name] || e.name}{" "}
                {e.input?.cached ? "· 缓存" : ""}
              </summary>
              {(e.input?.purpose || e.output?.summary || e.output?.reason) && (
                <p>
                  {e.input?.purpose || e.output?.summary || e.output?.reason}
                </p>
              )}
              <pre>{JSON.stringify(e, null, 2)}</pre>
            </details>
          ))}
        </div>
        <div>
          <h3>战略变化</h3>
          <small>上一版建议</small>
          <p>
            {current?.context.activePlan?.strategy.currentObjective ||
              (trace?.policy === "rule"
                ? current?.context.previousAdvice?.goal
                : null) ||
              "暂无"}
          </p>
          <small>本次建议</small>
          <h3>{final?.pick.label || "—"}</h3>
          <p>{final?.goal}</p>
          <p>{final?.reason}</p>
          <p>{final?.uncertainty}</p>
          {current && (
            <>
              <small>资源约束</small>
              <p>
                {trace?.policy === "llm" ? (
                  (final?.profile?.strategy.resources.goldReserve ?? "未指定") +
                  " · 金币预留"
                ) : (
                  <>
                    预留 {current.context.reserve} 金币 ·{" "}
                    {current.context.safe ? "保血" : "常规"}
                  </>
                )}
              </p>
              {current.state.actMap && <Sandbox key={trace.id} id={trace.id} />}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
function Sandbox({ id }) {
  const [result, set] = useState(null);
  async function preview(e) {
    e.preventDefault();
    const args = Object.fromEntries(
      [...new globalThis.FormData(e.target)]
        .filter(([, v]) => v)
        .map(([k, v]) => [k, Number(v)]),
    );
    try {
      const r = await fetch("/api/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, args }),
      });
      if (!r.ok) throw Error();
      set(await r.json());
    } catch {
      set("试算失败，请检查参数");
    }
  }
  return (
    <form onSubmit={preview}>
      <h3>隔离试算</h3>
      {Object.entries({ overall: "战力倍率", hp: "生命", gold: "金币" }).map(
        ([k, v]) => (
          <input
            key={k}
            type="number"
            step="any"
            name={k}
            placeholder={v}
            aria-label={v}
          />
        ),
      )}
      <button>本地模拟路线</button>
      {result?.recommendation && (
        <p>
          本地建议 · {result.recommendation}　{result.goal}
        </p>
      )}
      {result && (
        <pre>
          {JSON.stringify(
            result.routes?.map((r) => ({
              route: r.category,
              ...r.projection,
            })) || result,
            null,
            2,
          )}
        </pre>
      )}
    </form>
  );
}
