const { setTimeout, clearTimeout } = require("node:timers");
const { randomUUID } = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const { Subject } = require("rxjs");
const scope = new AsyncLocalStorage();

// Only public model output and tool payloads enter the trace.
function clean(value) {
  return JSON.parse(
    JSON.stringify(value, (key, v) => {
      if (
        /authorization|api_?key|password|secret|reasoning_content|player_id|player_token/i.test(
          key,
        )
      )
        return undefined;
      return typeof v === "string"
        ? v.replace(/sk-[\w-]{10,}/g, "[redacted]")
        : v;
    }),
  );
}
class TraceService {
  stream = new Subject();
  mode = "run";
  constructor(db) {
    this.db = db;
    db.exec(
      "CREATE TABLE IF NOT EXISTS agent_trace(id TEXT PRIMARY KEY, summary TEXT, payload TEXT)",
    );
    db.exec(
      "CREATE TABLE IF NOT EXISTS studio_log(id INTEGER PRIMARY KEY,time TEXT NOT NULL,text TEXT NOT NULL,traceId TEXT)",
    );
    for (const row of db
      .prepare(
        "SELECT payload FROM agent_trace WHERE json_extract(summary,'$.status')='运行中'",
      )
      .all()) {
      const a = JSON.parse(row.payload);
      a.status = "已中断";
      for (const item of [...a.events, ...(a.requests || [])])
        if (item.status === "运行中") item.status = a.status;
      this.persist(a);
    }
  }
  list(before = 0) {
    return this.db
      .prepare(
        "SELECT rowid AS cursor,summary FROM agent_trace WHERE rowid < ? ORDER BY rowid DESC LIMIT 100",
      )
      .all(Number(before) || Number.MAX_SAFE_INTEGER)
      .map((r) => ({ ...JSON.parse(r.summary), cursor: r.cursor }));
  }
  logs(before = 0) {
    return this.db
      .prepare(
        "SELECT id,time,text,traceId FROM studio_log WHERE id < ? ORDER BY id DESC LIMIT 100",
      )
      .all(Number(before) || Number.MAX_SAFE_INTEGER);
  }
  log(text, time = new Date().toISOString()) {
    const item = {
      time,
      text: clean(String(text)),
      traceId: this.active?.id ?? null,
    };
    item.id = Number(
      this.db
        .prepare("INSERT INTO studio_log(time,text,traceId) VALUES(?,?,?)")
        .run(time, item.text, item.traceId).lastInsertRowid,
    );
    return item;
  }
  // Keep the same rowid as a trace progresses, including on cancellation or failure.
  persist(a) {
    this.db
      .prepare(
        "INSERT INTO agent_trace(id,summary,payload) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET summary=excluded.summary,payload=excluded.payload",
      )
      .run(a.id, JSON.stringify(this.summary(a)), JSON.stringify(a));
  }
  summary({
    id,
    agent,
    scene,
    floor,
    at,
    status,
    ms,
    runId,
    policy,
    snapshotId,
    trigger,
  }) {
    return {
      id,
      agent,
      scene,
      floor,
      at,
      status,
      ms,
      runId,
      policy,
      snapshotId,
      trigger,
    };
  }
  get(id) {
    if (this.active?.id === id) return this.active;
    return JSON.parse(
      this.db.prepare("SELECT payload FROM agent_trace WHERE id=?").get(id)
        ?.payload || "null",
    );
  }
  notify() {
    this.persist(this.active);
    this.stream.next({ data: this.active.id });
  }
  control(mode) {
    if (!["run", "step", "round", "pause"].includes(mode))
      throw Error("无效调试模式");
    this.mode = mode;
    if (mode !== "pause") this.resume?.();
  }
  async checkpoint(name) {
    if (this.mode === "run" || (this.mode === "round" && name !== "模型"))
      return;
    const a = this.active;
    a.waiting = name;
    this.notify();
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("调试暂停超时")), 60000);
        this.resume = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    } finally {
      delete this.resume;
      delete a.waiting;
      this.notify();
    }
    a.check();
  }
  async run(meta, stale, fn) {
    const a = (this.active = {
      ...clean(meta),
      id: randomUUID(),
      at: Date.now(),
      status: "运行中",
      events: [],
      requests: [],
      check() {
        if (stale()) throw Error("局面已变化");
      },
    });
    Object.defineProperty(a, "abort", { value: new AbortController() });
    this.notify();
    try {
      const result = await scope.run(this, fn);
      a.status = result ? "完成" : "已取消";
      a.snapshotId = result;
      return result;
    } catch (e) {
      a.status = stale() ? "已取消" : "失败";
      a.error = clean(e.message);
      throw e;
    } finally {
      a.ms = Date.now() - a.at;
      this.active = null;
      this.persist(a);
      this.stream.next({ data: a.id });
    }
  }
}
async function span(name, input, fn, parent) {
  const service = scope.getStore();
  if (!service) return fn();
  const a = service.active;
  a.check();
  const event = {
    name,
    id: a.events.length + 1,
    parent: parent ?? a.id,
    at: Date.now(),
    input: clean(input ?? {}),
    status: "运行中",
  };
  a.events.push(event);
  service.notify();
  try {
    if (
      !["State", "Decision", "Map", "Event", "Resources", "Deck"].includes(name)
    )
      await service.checkpoint(name);
    a.check();
    const start = Date.now();
    const result = await fn(event.id);
    event.ms = Date.now() - start;
    event.output = clean(result ?? null);
    event.status = "完成";
    return result;
  } catch (e) {
    event.status = "失败";
    event.error = clean(e.message);
    throw e;
  } finally {
    service.notify();
  }
}
// Each provider request is counted once, even if its enclosing agent later falls back.
async function recordRequest(messages, model, fn, diagnostic = {}) {
  const service = scope.getStore();
  const trace = service?.active;
  if (!trace) return fn(() => {});
  const owner = trace.events.findLast((e) => e.status === "运行中");
  const row = {
    at: Date.now(),
    step: owner?.id,
    agent: owner?.name,
    model,
    status: "运行中",
    messages: messages.map((m) => {
      let content = m.content;
      if (m.role === "user") {
        try {
          content = JSON.parse(content);
        } catch {
          content = "[无法解析的请求]";
        }
      }
      return { role: m.role, content: clean(content) };
    }),
  };
  trace.requests.push(row);
  service.notify();
  try {
    const response = await fn((usage) => {
      row.usage = clean(usage || {});
    });
    row.output = clean(response);
    row.status = "完成";
    return response;
  } catch (error) {
    row.error = clean(error.message);
    row.status = "失败";
    throw error;
  } finally {
    Object.assign(row, clean(diagnostic));
    row.ms = Date.now() - row.at;
    service.persist(trace);
  }
}
module.exports = { TraceService, span, scope, recordRequest };
