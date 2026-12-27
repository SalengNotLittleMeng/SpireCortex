import { useEffect, useState, useRef } from "react";

// Read trace endpoints only. Viewing a past node must never switch the game to replay mode.
export default function useDecisionLog() {
  const [rows, setRows] = useState([]);
  const paged = useRef(false);
  const [more, setMore] = useState(false);
  const [choice, select] = useState("");
  const [trace, setTrace] = useState(null);
  const [error, setError] = useState("");
  async function older() {
    const cursor = rows.at(-1)?.cursor;
    if (!cursor) return;
    try {
      const res = await fetch("/api/traces?before=" + cursor);
      if (!res.ok) throw Error();
      const page = await res.json();
      setRows((old) => [
        ...new Map([...old, ...page].map((r) => [r.id, r])).values(),
      ]);
      paged.current = true;
      setMore(page.length === 100);
    } catch {
      setError("较早日志读取失败");
    }
  }
  useEffect(() => {
    let stopped = false,
      loading = false,
      pending = false,
      loaded = "",
      timer;
    async function get(url) {
      const r = await fetch("/api/traces" + url, { cache: "no-store" });
      if (!r.ok) throw Error();
      return r.json();
    }
    async function update() {
      if (stopped) return;
      if (loading) {
        pending = true;
        return;
      }
      loading = true;
      try {
        const list = await get("");
        if (stopped) return;
        setRows((old) =>
          [...new Map([...old, ...list].map((r) => [r.id, r])).values()].sort(
            (a, b) => b.cursor - a.cursor,
          ),
        );
        if (!paged.current) setMore(list.length === 100);
        const current = choice
          ? { id: choice }
          : list.find((r) => r.agent) || list[0];
        if (current && current.id !== loaded) {
          const item = await get("/" + current.id);
          if (stopped) return;
          if (!item) throw Error();
          setTrace(item);
          if (item.status !== "运行中") loaded = item.id;
        }
        setError("");
      } catch {
        if (!stopped) setError("日志连接中断，正在重试");
      } finally {
        loading = false;
        if (pending && !stopped) {
          pending = false;
          schedule();
        }
      }
    }
    function schedule() {
      globalThis.clearTimeout(timer);
      timer = globalThis.setTimeout(update, 120);
    }
    const stream = new globalThis.EventSource("/api/events");
    stream.onmessage = schedule;
    stream.onopen = schedule;
    const poll = setInterval(update, 5000);
    update();
    return () => {
      stopped = true;
      globalThis.clearTimeout(timer);
      clearInterval(poll);
      stream.close();
    };
  }, [choice]);
  return { rows, trace, choice, select, error, older, more };
}
