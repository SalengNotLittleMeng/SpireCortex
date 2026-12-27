const { TraceService, span } = require("../tracing/trace.service");
const gate = require("../providers/model-gate");
const normalize = require("../core/normalize"),
  key = require("../core/state-key");
module.exports = class SessionService {
  shopPause = new (require("./shop-pause"))();
  snapshot = {};
  policy = "rule";
  mode = "提示";
  epoch = 0;
  busy = false;
  error = "";
  constructor(bridge, agents, strategy, store, executor) {
    this.trace = new TraceService(store.db);
    this.continuity = new (require("../memory/log-continuity"))(store.db);
    this.logs = this.trace.logs();
    Object.assign(this, { bridge, agents, strategy, store, executor });
  }

  logs = [];
  log(text) {
    this.logs.unshift(this.trace.log(text));
    this.logs.length = Math.min(100, this.logs.length);
  }
  watchShop(raw) {
    const old = this.shopPause.reason;
    this.shopPause.observe(raw);
    if (!old && this.shopPause.reason) {
      this.log("商店暂停推理 · " + this.shopPause.reason);
      this.trace.active?.abort?.abort();
      this.trace.resume?.();
      if (this.mode === "自动") this.mode = "提示";
    } else if (old && !this.shopPause.reason)
      this.log("已离开商店，解除商店暂停");
  }
  receive(raw) {
    const panel = this.bridge.panel;
    if (!panel.online) {
      this.log("游戏面板已连接");
      // A returning panel may never issue a new connect command.
      if (this.bridge.readOnly && this.continuity.active)
        this.reconnecting = true;
    }
    panel.update(raw);
    if (!this.bridge.readOnly)
      return "工作台已连接 · 等待接入\n请在网页选择「接入面板」";
    this.watchShop(raw);
    const { decision, state, revision } = this.snapshot;
    const source = this.modelStatus();
    const badge = source.requesting
      ? "DeepSeek 请求中"
      : source.selected
        ? "DeepSeek 已选用"
        : gate.enabled
          ? "AI 未接管 · 本地规则"
          : "AI 关闭 · 本地规则";
    if (this.mode === "暂停")
      return "工作台已暂停 · " + (this.error || "请重新分析");
    if (this.shopPause.reason && this.busy)
      return "商店推理暂停中 · 正在停止旧请求";
    if (this.shopPause.reason)
      return "商店推理已暂停 · 自由购物中\n手动继续或离店后恢复";
    if (this.error) return "已连接 · " + this.error.slice(0, 80);
    if (this.busy || revision !== panel.revision) return badge + " · 分析中";
    if (this.snapshot.skipped) return badge + " · " + this.snapshot.skipped;
    if (!decision)
      return badge + " · " + (raw.context || "等待对局") + " · 暂无建议";
    return [
      "已连接 · " +
        state.agent +
        " / " +
        (decision.policy === "route"
          ? "路线快速决策"
          : decision.advisoryOnly
            ? "AI 降级 · 候选参考"
            : decision.policy === "llm"
              ? "DeepSeek"
              : this.snapshot.requestedPolicy === "llm"
                ? "AI 降级 · 本地规则"
                : source.selected
                  ? "旧规则建议 · AI 下次生效"
                  : "AI 未接管 · 本地规则"),
      decision.pick.label,
      decision.reason.slice(0, 110),
    ].join("\n");
  }
  modelStatus() {
    const selected = gate.enabled && this.policy === "llm";
    const requesting = !!this.trace.active?.requests.some(
      (r) => r.status === "运行中",
    );
    return { selected, requesting };
  }
  status() {
    return {
      shopPause: this.shopPause.reason,
      logLinks: this.continuity.active?.links,
      logResume: this.continuity.active?.pending?.floor,
      traceMode: this.trace.mode,
      modelEnabled: gate.enabled,
      modelStatus: this.modelStatus(),
      x: this.shopPause.reason
        ? { ...this.snapshot, decision: undefined }
        : this.snapshot,
      panel: this.bridge.panel.describe(),
      readOnly: this.bridge.readOnly,
      logs: this.logs,
      mode: this.mode,
      policy: this.policy,
      busy: this.busy,
      error: this.error,
      live: this.bridge.live,
      history: this.store.list(),
    };
  }
  async analyze(cancelled, force = true) {
    const revision = this.bridge.readOnly
      ? this.bridge.panel.revision
      : undefined;
    const raw = await this.bridge.read();
    if (
      cancelled() ||
      (!force &&
        revision === this.snapshot.revision &&
        key(raw) === key(this.snapshot.raw || {}))
    )
      return;
    if (this.bridge.live && !this.bridge.readOnly) this.watchShop(raw);
    const state = normalize(raw);
    if (
      this.bridge.readOnly &&
      this.reconnecting &&
      state.scene !== "unknown"
    ) {
      this.reconnecting = false;
      if (state.scene !== "game_over") {
        this.continuity.reset();
        this.strategy.reset();
      }
    }
    const context = this.bridge.replay
      ? this.bridge.current.snapshot.context
      : this.strategy.observe(state, this.policy);
    if (this.bridge.live && !this.bridge.replay)
      this.continuity.observe(state, context, this.strategy);
    // Offline rule fixtures still support deterministic step-through without a provider.
    const skipped =
      this.bridge.live || this.policy === "llm"
        ? require("./decision-filter")(state)
        : null;
    if (this.shopPause.reason || skipped) {
      // Keep observed facts current without storing a fictitious recommendation.
      this.snapshot = {
        revision,
        skipped,
        forcedRoute:
          state.scene === "map" && state.actions.length === 1
            ? require("../coordination/route-reuse").forced(state, context)
            : undefined,
        raw,
        state,
        context,
        time: new Date().toISOString(),
      };
      return;
    }
    this.log(
      (state.agent || state.scene || "等待读取") +
        " · " +
        this.policy +
        " · 分析开始",
    );
    const stale = () =>
      cancelled() ||
      (this.bridge.readOnly &&
        (!this.bridge.panel.online || revision !== this.bridge.panel.revision));
    try {
      await this.trace.run(
        {
          runId: context.runId,
          trigger: context.trigger,
          policy: this.policy,
          scene: state.scene,
          agent: state.agent,
          floor: state.floor,
          replay: this.bridge.replay,
        },
        stale,
        async () => {
          await span("State", {}, () => ({ state, context }));
          const decision = await this.agents.decide(
            state,
            context,
            this.policy,
          );
          if (stale()) return;
          require("../agents/shop/removal-notice")(state, decision);
          await span(
            "Decision",
            {},
            () =>
              decision && {
                pick: decision.pick,
                removalNotice: decision.removalNotice,
                reason: decision.reason,
                usage: decision.usage,
                goal: decision.planning?.goal,
                profile: decision.planning?.profile,
                uncertainty: decision.planning?.uncertainty,
                policy: decision.policy,
                phase: decision.planning?.phase,
                routeSelection:
                  decision.policy === "route"
                    ? decision.planning.selected
                    : undefined,
                deckReviewSource:
                  decision.planning?.reports?.Deck?.data?.reviewSource,
              },
          );
          if (cancelled()) return;
          if (
            this.bridge.readOnly &&
            (!this.bridge.panel.online ||
              revision !== this.bridge.panel.revision)
          ) {
            this.log("局面变化，丢弃过期结果");
            return;
          }
          this.log(
            decision
              ? state.agent +
                  " → " +
                  decision.pick.label +
                  " · " +
                  decision.ms +
                  " ms" +
                  (decision.usage
                    ? " · " + decision.usage.total_tokens + " tokens"
                    : "")
              : "等待合法操作",
          );
          const snapshot = {
            revision,
            raw,
            state,
            context,
            decision,
            requestedPolicy: this.policy,
            replay: this.bridge.replay,
            time: new Date().toISOString(),
          };
          snapshot.id = this.store.save(snapshot);
          if (decision?.planning && !decision.advisoryOnly) {
            const plan = decision.planning;
            if (!this.bridge.replay) {
              if (decision.policy !== "route")
                this.strategy.remember(plan, snapshot.id);
              snapshot.situationAfter = this.strategy.situation?.snapshot();
            }
            this.log(
              decision.policy === "route"
                ? decision.reason
                : "Deep Agents · " +
                    Object.keys(plan.reports).join(" / ") +
                    " → 战略 · " +
                    (plan.scenarios?.length ?? state.actions.length) +
                    " 个候选",
            );
          }
          this.snapshot = snapshot;
          if (this.bridge.live && !decision?.advisoryOnly)
            this.shopPause.remember(snapshot);
          if (!decision && !this.bridge.readOnly) this.mode = "暂停";
          return snapshot.id;
        },
      );
    } catch (e) {
      if (!stale()) throw e;
    }
  }
  async command({ op, id, policy }) {
    if (op === "joinLogs" || op === "separateLogs")
      return this.continuity.choose(id, op === "joinLogs");
    if (op === "traceMode") {
      this.trace.control(id);
      return;
    }
    if (op === "pause" || op === "modelOff") this.trace.control("run");
    if (op !== "tick") this.log("请求 · " + op);
    if (op === "modelOn") {
      if (policy === "llm") {
        if (this.busy || !this.bridge.readOnly || !this.bridge.panel.online)
          throw Error("请先接入在线游戏并等待当前分析完成");
        gate.enable();
        this.policy = "llm";
        this.log("已选用 DeepSeek，下个决策节点开始调用");
        return;
      }
      gate.enable();
      this.log("已授权模型调用，当前策略保持不变");
      return;
    }
    if (op === "modelOff") {
      gate.disable();
      this.epoch++;
      this.policy = "rule";
      this.mode = "提示";
      this.error = "";
      if (this.snapshot.decision?.policy === "llm") {
        this.snapshot = {};
        this.mode = "暂停";
      }
      this.log("已禁止模型调用，切回本地规则");
      return;
    }
    if (policy === "llm" && !gate.enabled) throw Error("请先开启模型调用");
    if (op === "pause") {
      this.epoch++;
      this.mode = "暂停";
      return;
    }
    if (this.busy) throw Error("正在处理");
    if (op === "resumeShop") {
      if (!this.shopPause.reason) throw Error("当前没有暂停的商店推理");

      if (this.bridge.readOnly && !this.bridge.panel.online)
        throw Error("面板离线");
      this.shopPause.reset();
      if (this.bridge.readOnly) this.watchShop(this.bridge.panel.raw);
      this.log("按当前商店情况继续推理");
    }
    this.busy = true;
    this.error = "";
    const epoch = this.epoch;
    const cancelled = () => epoch !== this.epoch;
    try {
      if (policy && !["rule", "llm"].includes(policy)) throw Error("策略无效");
      if (op === "step" || op === "start") {
        if (
          this.bridge.readOnly ||
          this.bridge.replay ||
          !this.snapshot.decision ||
          id !== this.snapshot.id
        )
          throw Error("请重新分析");
        if (this.snapshot.decision.advisoryOnly)
          throw Error("商店候选仅供参考，不能自动执行");
        if (op === "start") {
          this.mode = "自动";
          return;
        }
        if (this.mode === "暂停") throw Error("请重新分析");
        await this.executor.execute(this.snapshot, cancelled);
        if (cancelled()) return;
        await this.analyze(cancelled);
        if (!cancelled() && key(this.snapshot.raw) === this.executor.last)
          throw Error("未观察到变化，已暂停");
        return;
      }
      this.mode = "提示";
      if (["live", "panel", "mock", "replay"].includes(op)) {
        const past = op === "replay" ? this.store.get(id) : null;
        if (
          !(op === "panel" && this.bridge.readOnly) &&
          !(op === "live" && this.bridge.live && !this.bridge.readOnly)
        )
          this.shopPause.reset();
        this.reconnecting = false;
        this.bridge.connect(op, past);
        if (op === "panel" && this.bridge.panel.online)
          this.watchShop(this.bridge.panel.raw);
        this.continuity.reset();
        this.strategy.reset();
        this.executor.reset();
        this.snapshot = {};
      } else if (!["analyze", "tick", "resumeShop"].includes(op))
        throw Error("未知操作");
      if (policy) this.policy = policy;
      await this.analyze(cancelled, op !== "tick");
    } catch (error) {
      if (cancelled()) return;
      this.error = error.message;
      this.log("异常 · " + this.error);
      this.mode = "暂停";
      throw error;
    } finally {
      this.busy = false;
    }
  }
};
