const {
  Controller,
  Inject,
  Get,
  Post,
  Body,
  HttpCode,
  BadRequestException,
} = require("@nestjs/common");
const Session = require("./session.service");
class StudioController {
  constructor(session) {
    this.session = session;
  }
  panel({ resumeShop, ...raw }) {
    const status = this.session.receive(raw);
    if (
      resumeShop === true &&
      this.session.bridge.readOnly &&
      this.session.shopPause.reason &&
      !this.session.busy &&
      this.session.mode !== "暂停"
    ) {
      this.session
        .command({ op: "resumeShop" })
        .catch((e) => this.session.log(e.message));
      return "已连接 · 按当前情况继续推理";
    }
    return status;
  }
  // 试算只读取当前快照，绕过会话命令、模型、数据库写入和游戏执行器。
  preview(body) {
    const { state, id } = this.session.snapshot;
    if (!state?.actMap || body?.id !== id)
      throw new BadRequestException({ error: "地图已更换，请重新试算" });
    try {
      return require("../agents/map/graph")(state, {
        ...body.profile,
        source: "manual",
      });
    } catch (error) {
      throw new BadRequestException({ error: error.message });
    }
  }
  logs(before) {
    return this.session.trace.logs(before);
  }
  traces(before) {
    return this.session.trace.list(before);
  }
  trace(id) {
    return this.session.trace.get(id);
  }
  events() {
    return this.session.trace.stream.asObservable();
  }
  async sandbox(body) {
    try {
      const a = this.trace(body.id);
      const { state, context } = a.events.find(
        (e) => e.name === "State",
      ).output;
      const { hypothesis, simulate } = require("../coordination/tool-registry");
      if (!state.actions.length || state.agent === "Combat")
        return simulate(state, body.args);
      const copy = hypothesis(state, body.args);
      const { safe, reserve } =
        new (require("../agents/strategy/strategy.agent"))().observe(copy);
      const result = await this.session.agents.planner.decide(
        this.session.agents.agents[copy.agent],
        copy,
        { ...context, safe, reserve },
        { name: "rule" },
      );
      return {
        recommendation: result.pick.label,
        goal: result.planning.goal,
        routes: result.planning.reports.Map.data.routes,
      };
    } catch {
      throw new BadRequestException();
    }
  }
  knowledge(body) {
    const { toolsFor, manifest } = require("../knowledge/service");
    const tools = toolsFor(this.session.snapshot.state || {});
    if (!Object.hasOwn(tools, body?.tool)) throw new BadRequestException();
    return { manifest, result: tools[body.tool](body.args || {}) };
  }
  status() {
    return this.session.status();
  }
  async command(body) {
    try {
      await this.session.command(body);
      return {};
    } catch (error) {
      throw new BadRequestException({ error: error.message });
    }
  }
}
// 使用原生 JS 应用 Nest 装饰器，运行时无需 Babel。
Controller("api")(StudioController);
Inject(Session)(StudioController, undefined, 0);
const proto = StudioController.prototype;
Get()(proto, "status", Object.getOwnPropertyDescriptor(proto, "status"));
Body()(proto, "command", 0);
for (const decorator of [Post(), HttpCode(200)])
  decorator(
    proto,
    "command",
    Object.getOwnPropertyDescriptor(proto, "command"),
  );
module.exports = StudioController;

Body()(proto, "panel", 0);
Post("panel")(proto, "panel", Object.getOwnPropertyDescriptor(proto, "panel"));

Body()(proto, "preview", 0);
Post("preview")(
  proto,
  "preview",
  Object.getOwnPropertyDescriptor(proto, "preview"),
);

const { Param, Sse, Query } = require("@nestjs/common");
for (const name of ["traces", "logs"]) Query("before")(proto, name, 0);
Param("id")(proto, "trace", 0);
Body()(proto, "sandbox", 0);
Body()(proto, "knowledge", 0);
for (const [name, decorator] of Object.entries({
  traces: Get("traces"),
  logs: Get("logs"),
  trace: Get("traces/:id"),
  events: Sse("events"),
  sandbox: Post("sandbox"),
  knowledge: Post("knowledge"),
}))
  decorator(proto, name, Object.getOwnPropertyDescriptor(proto, name));
