import React, { useState, useEffect } from "react";
import { Effects } from "./EventReport";
const modes = {
  event: "事件与先古之民",
  eventRelic: "事件遗物选项",
  silent: "猎手卡牌",
  all: "全部收录卡牌",
  relic: "遗物",
  potion: "药水",
  held: "当前药水",
  deck: "当前卡组",
  owned: "当前遗物",
  term: "关键词与状态",
};
export default function Knowledge({ snapshotId }) {
  const [open, toggle] = useState(false),
    [mode, change] = useState("silent"),
    [keyword, search] = useState(""),
    [offset, page] = useState(0),
    [data, set] = useState(null);
  useEffect(() => {
    if (!open) return;
    const relic = ["relic", "owned"].includes(mode);
    const potion = ["potion", "held"].includes(mode);
    const tool = ["event", "eventRelic"].includes(mode)
      ? "search_events"
      : mode === "term"
        ? "get_keyword"
        : potion
          ? "search_potions"
          : relic
            ? "search_relics"
            : "search_cards";
    const args = ["event", "eventRelic"].includes(mode)
      ? { keyword, offset, limit: 6, relicOptions: mode === "eventRelic" }
      : mode === "term"
        ? { keyword }
        : {
            keyword,
            scope:
              {
                silent: "CHARACTER_POOL",
                deck: "CURRENT_DECK",
                owned: "CURRENT_RUN",
                held: "CURRENT_RUN",
              }[mode] || "ALL",
            offset,
            limit: 6,
          };
    let active = true;
    const timer = globalThis.setTimeout(async () => {
      try {
        const r = await fetch("/api/knowledge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tool, args }),
        });
        if (!r.ok) throw Error();
        const payload = await r.json();
        if (active) set(payload);
      } catch {
        if (active) set({ result: { error: "查询失败" } });
      }
    }, 180);
    return () => {
      active = false;
      globalThis.clearTimeout(timer);
    };
  }, [open, mode, keyword, offset, snapshotId]);
  const r = data?.result;
  return (
    <details
      style={{ marginTop: 18 }}
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary>游戏知识库　/　静默猎手 · 本地查询</summary>
      <p>
        Spire Codex 与本机中文快照 ·
        未确认游戏版本。当前对局以模组效果为准。关联仅表示文本或数据引用。
      </p>
      <nav>
        <select
          aria-label="查询范围"
          value={mode}
          onChange={(e) => {
            change(e.target.value);
            page(0);
            set(null);
          }}
        >
          {Object.entries(modes).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="检索"
          style={{ padding: 10, borderRadius: 8, width: "min(300px,100%)" }}
          placeholder={
            mode === "term" ? "完整名称，例如中毒" : "名称、ID 或效果，例如小刀"
          }
          value={keyword}
          onChange={(e) => {
            search(e.target.value);
            page(0);
          }}
        />
        {r?.total != null && <small>共 {r.total} 项</small>}
      </nav>
      {r?.slots && (
        <p>
          已持有 {r.slots.occupied} 瓶 · 容量 {r.slots.capacity ?? "未知"} ·
          空槽 {r.slots.free ?? "未知"}
        </p>
      )}
      {r?.items?.map((x, i) => (
        <article key={i}>
          <span>
            {x.cost != null ? x.cost + " 费　" : ""}
            {x.type} {x.rarity}
          </span>
          {x.slot != null && <small>槽位 {x.slot + 1}　</small>}
          <strong>{x.name}</strong>　{x.en} <small>{x.id}</small>
          <p>
            {x.keywords?.join(" · ")}　{x.description || "未收录效果文本"}
          </p>
          {x.texts && (
            <details>
              <summary>查看完整内容与选项</summary>
              {x.options.map((o) => (
                <article key={o.key}>
                  <b>{o.title || o.key}</b>
                  <p>{o.description}</p>
                  <Effects option={o} />
                </article>
              ))}
              {Object.entries(x.texts)
                .filter(([key]) => !key.includes(".options."))
                .map(([key, text]) => (
                  <p key={key}>
                    <small>{key}</small>
                    <br />
                    {text}
                  </p>
                ))}
            </details>
          )}
          {x.note && <p>使用提示　{x.note}</p>}
          {x.referencePrice && (
            <small>
              参考价格 {x.referencePrice.min}–{x.referencePrice.max} 金币 ·
              以商店为准
            </small>
          )}
          {x.unresolved && <p>动态数值待实机确认</p>}
          {x.upgradedDescription && <p>升级后　{x.upgradedDescription}</p>}
          {x.upgrade && (
            <p>
              升级变化　
              {Object.entries(x.upgrade)
                .map(([k, v]) => k + " " + v)
                .join(" · ")}
            </p>
          )}
          {x.references?.length > 0 && (
            <small>{x.references.join(" · ")}</small>
          )}
        </article>
      ))}
      <p>
        {r?.unavailable ||
          r?.error ||
          (r?.items?.length === 0 ? "无匹配记录" : "")}
      </p>
      {mode !== "term" && (
        <nav>
          <button disabled={!offset} onClick={() => page(offset - 6)}>
            上一页
          </button>
          <button
            disabled={r?.nextOffset == null}
            onClick={() => page(r.nextOffset)}
          >
            下一页
          </button>
        </nav>
      )}
    </details>
  );
}
