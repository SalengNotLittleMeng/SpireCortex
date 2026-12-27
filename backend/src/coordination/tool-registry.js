const graph = require("../agents/map/graph");
const { span } = require("../tracing/trace.service");
const limits = require("../evaluation/parameters/strategy");

// Hypotheses are evaluated on a private copy; no executor is available here.
function hypothesis(state, args) {
  const copy = structuredClone(state);
  const bounds = {
    hp: [1, copy.player.maxHp],
    gold: [0, 9999],
    overall: [0.1, 5],
  };
  for (const [key, v] of Object.entries(args)) {
    if (
      !Object.hasOwn(bounds, key) ||
      !Number.isFinite(v) ||
      v < bounds[key][0] ||
      v > bounds[key][1]
    )
      throw Error("模拟参数无效");
    if (key === "overall")
      copy.combatPower = { overall: v, confidence: 1, source: "hypothesis" };
    else copy.player[key] = v;
  }
  return copy;
}
function simulate(state, args) {
  return graph(hypothesis(state, args)) || { unavailable: "地图不可见" };
}
// Each requested specialist gets only observed facts and the last model plan.
function registry({ state, memory, specialists, reports, routes, provider }) {
  const scenario = require("./decision-context");
  const phase = scenario.phase(state);
  const cache = new Map();
  const prefix = "r" + require("node:crypto").randomUUID().slice(0, 6) + "-";
  let calls = 0;
  const strategy = memory.activePlan?.strategy ?? null;
  const runTeam = require("./deep-team");
  async function analyze(name, source = state) {
    const report = await runTeam(
      { [name]: specialists[name] },
      { state: source, strategy },
      async (records) => records[name],
    );
    reports[name] = report;
    return report.data;
  }
  function register(result) {
    const rows = (result.routes || []).map((r) => {
      const routeId = prefix + (routes.size + 1);
      routes.set(routeId, r);
      return { ...r, routeId };
    });
    return { ...result, routes: rows };
  }
  async function powered() {
    return {
      ...state,
      combatPower: await specialists.Deck.powerProfile(state),
    };
  }
  const knowledge = require("../knowledge/service").toolsFor(state);
  let consult, rewards;
  const tools = {
    analyzeShop: (args, budget) => {
      if (state.scene !== "shop" || !state.data.items?.length)
        return { unavailable: "当前没有可分析的商店商品" };
      consult ??= require("../agents/shop/shop.agent").consult(
        state,
        memory,
        reports,
        provider,
      );
      return consult(args, budget);
    },
    ...knowledge,
    reviewRewards: (args, budget) => {
      if (!specialists.Deck?.rewardReview || !reports.CardImpact)
        return { error: "当前没有选牌报告" };
      rewards ??= specialists.Deck.rewardReview.session(
        state,
        memory,
        reports.CardImpact.data,
        provider,
      );
      return rewards(args, budget);
    },
    evaluateCards: (args) =>
      require("../evaluation/cards").evaluate(state, args),
    compareRewards: async () => {
      const source = await powered();
      const choices = require("../agents/deck/candidates")(source);
      if (!choices.length) return { unavailable: "没有可确认的单选卡牌奖励" };
      const result = await specialists.Map.compare(source, choices);
      return { ...result, groups: result.groups.map(register) };
    },
    history: () => memory.history || [],
    deck: async () => ({
      ...(reports.Deck?.data ?? (await analyze("Deck"))),
      profile: (await powered()).combatPower,
      cards: state.player.deck,
    }),
    resources: () => ({
      hp: state.player.hp,
      maxHp: state.player.maxHp,
      gold: state.player.gold,
      potions: state.player.potions,
    }),
    compareEvent: (args) =>
      require("../agents/event/compare")(
        args,
        reports.Event?.data,
        state,
        specialists.Map,
        register,
      ),
    event: async () =>
      state.agent === "Event"
        ? await analyze("Event")
        : { unavailable: "当前没有事件" },
    map: () => state.actMap || state.map || { unavailable: "没有地图" },
    routes: async () => register(await analyze("Map", await powered())),
    shop: () =>
      state.scene === "shop"
        ? state.data.items || []
        : { unavailable: "未进入商店" },
    stats: () => {
      const data = require("../evaluation/parameters/community.json");
      const { damage, ...stats } = data.acts[(state.act || 1) - 1] || {};
      return {
        gameVersion: data.gameVersion,
        runs: data.runs,
        act: state.act || 1,
        stats,
        source: data.source,
        referenceOnly: true,
      };
    },
    simulate: async (args) => register(simulate(await powered(), args)),
  };
  return async function request({ tool, args = {}, purpose }, parent, budget) {
    if (
      ++calls > limits.tools ||
      !Object.hasOwn(tools, tool) ||
      !args ||
      typeof args !== "object" ||
      Array.isArray(args) ||
      (tool !== "compareEvent" &&
        tool !== "simulate" &&
        tool !== "analyzeShop" &&
        tool !== "reviewRewards" &&
        tool !== "evaluateCards" &&
        !Object.hasOwn(knowledge, tool) &&
        Object.keys(args).length)
    )
      throw Error("工具请求无效");
    if (scenario.blocked(phase, tool, args))
      return { unavailable: "当前阶段不使用该工具，请按阶段规则决策" };
    const key =
      tool +
      JSON.stringify(args, Object.keys(args).sort()) +
      (tool === "analyzeShop"
        ? JSON.stringify(reports.Map?.data?.routes?.map((r) => r.path))
        : "");
    const cached =
      cache.has(key) &&
      !(tool === "reviewRewards" && (!args.mode || args.mode === "NORMAL"));
    return span(
      tool,
      { args, purpose, cached },
      async () => {
        if (!cached) cache.set(key, await tools[tool](args, budget));
        else if (
          tool === "analyzeShop" &&
          reports.Shop &&
          !cache.get(key).error?.startsWith("商店参数")
        ) {
          reports.Shop.data.activeRequest = args;
          reports.Shop.data.rounds.push({
            request: args,
            cached: true,
            ...cache.get(key),
          });
        }
        return scenario.project(cache.get(key), phase);
      },
      parent,
    );
  };
}
module.exports = { registry, simulate, hypothesis };
