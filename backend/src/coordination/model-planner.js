const { context, validate } = require("../agents/strategy/contract");
const { span } = require("../tracing/trace.service");
const { registry } = require("./tool-registry");

// No rule scores, recommendations or fixed team batch on this path.
module.exports = async function plan(
  state,
  memory,
  policy,
  specialists,
  reports = {},
) {
  const started = Date.now();
  const routes = new Map();
  const previousVersion = memory.activePlan?.version ?? 0;
  const scenario = require("./decision-context").phase(state);
  if (scenario)
    memory = {
      ...memory,
      activePlan: null,
      history: [],
      report: undefined,
      situation: undefined,
      previousAdvice: undefined,
    };
  const strategy = context(memory);
  if (scenario) {
    strategy.phase = scenario;
    strategy.version = previousVersion;
  }
  if (strategy.plan) delete strategy.plan.routeBaseline;
  const energy = require("../evaluation/cards/energy");
  strategy.energySupply = energy.supply(state.player);
  const ancient = require("../knowledge/ancient").recall(state);
  if (ancient.length) strategy.ancientCards = ancient;
  strategy.cardOperation = require("./card-operation")(
    state,
    memory.sourceEvent,
  );
  strategy.protectedCards =
    require("../agents/deck/removal-guard").protectedCards(state);
  if (strategy.plan && strategy.plan.act !== state.act) {
    strategy.plan.routePath = null;
    strategy.plan.routeLabel = null;
  }
  if (strategy.plan?.routePath && state.actMap?.currentCoord) {
    const { row, col } = state.actMap.currentCoord;
    const path = strategy.plan.routePath;
    const here = path.indexOf(row + ":" + col);
    if (here >= 0) strategy.plan.routePath = path.slice(here + 1);
    else if (Number(path[0]?.split(":")[0]) <= row) {
      strategy.plan.routePath = null;
      strategy.plan.routeLabel = null;
    }
  }
  strategy.situation = require("../agents/situation/summary")(memory.situation);
  const observations = memory.history || [];
  const before = observations.at(-2),
    now = observations.at(-1);
  // Only observed changes are carried forward. The model interprets their significance.
  if (before && now)
    strategy.changes = Object.fromEntries(
      Object.entries(now)
        .filter(([key, value]) => value != null && value !== before[key])
        .map(([key, value]) => [key, { from: before[key], to: value }]),
    );
  const invoke = registry({
    state,
    memory,
    specialists,
    reports,
    routes,
    provider: policy.provider,
  });
  const reuse = require("./route-reuse");
  let precomputed;
  if (
    state.agent === "Map" &&
    state.scene === "map" &&
    state.actMap?.nodes?.length &&
    state.map?.availableNodes?.length
  ) {
    const hit = reuse.cached(state, memory);
    if (hit) return reuse.decision(state, hit, started, reports);
    precomputed = await invoke({
      tool: "routes",
      purpose: "本地比较全部合法分支",
    });
    const same = reuse.consensus(state, precomputed);
    if (same) return reuse.decision(state, same, started, reports);
  }
  let deckUsage;
  if (state.player.deck?.length && specialists.Deck.assessment) {
    const deck = specialists.Deck;
    const data = await span("Deck", { scene: state.scene }, () =>
      deck.analyze({ state }),
    );
    const result = await deck.assessment.review(
      state,
      memory,
      policy.provider,
      data,
    );
    deckUsage = result.usage;
    reports.Deck = {
      name: "Deck",
      ms: Date.now() - started,
      data: {
        ...data,
        ...result,
        upgrades: require("../agents/deck/upgrades").order(
          data.upgrades,
          result.review,
        ),
        removal: require("../agents/deck/removal").plan(
          state,
          memory.tracking,
          result.review?.removal,
        ),
      },
    };
    strategy.deckReport = require("../agents/deck/assessment").summary(
      reports.Deck.data,
    );
  }
  const cards = require("../evaluation/cards");
  const acquisition = cards.compare(state);
  if (acquisition) {
    if (acquisition.construction)
      acquisition.construction.ports = Object.fromEntries(
        Object.entries(strategy.deckReport?.review?.assessment ?? {}).map(
          ([k, v]) => [k, v.status],
        ),
      );
    reports.CardImpact = { name: "CardImpact", data: acquisition };
    if (
      state.scene === "card_selection" &&
      state.data.isCardReward &&
      acquisition.rows &&
      specialists.Deck.rewardReview
    ) {
      deckUsage = { total_tokens: 0, ...deckUsage };
      await invoke(
        {
          tool: "reviewRewards",
          args: { mode: "NORMAL" },
          purpose: "批量评估未覆盖的卡牌机制",
        },
        undefined,
        {
          usage: deckUsage,
          deadline:
            started + require("../evaluation/parameters/strategy").timeout,
        },
      );
    }
    strategy.cardImpact = cards.summary(acquisition);
    if (acquisition.construction)
      strategy.rewardConstruction = {
        ...acquisition.construction,
        // Transient gold must not enter the reusable card-review cache.
        sealOfGoldTurns: strategy.energySupply.sealOfGoldTurns,
        energyEconomy: energy.economy(
          state.player,
          acquisition.rows,
          strategy.energySupply,
        ),
        rows: acquisition.construction.rows.map((row) => ({
          ...row,
          judgment: acquisition.rows.find((x) => x.actionId === row.actionId)
            ?.review?.construction,
        })),
      };
  }
  if (state.scene === "rest") {
    const map = state.actMap
      ? await invoke({
          tool: "routes",
          purpose: "比较火堆操作至下个恢复点的风险",
        })
      : null;
    const data = await span("Rest", {}, () =>
      new (require("../agents/rest/rest.agent"))().analyze({
        state,
        map,
        deck: reports.Deck?.data,
      }),
    );
    reports.Rest = { name: "Rest", data };
    strategy.rest = { ...data, upgrades: undefined };
  }
  if (state.agent === "Event" && specialists.Event) {
    const event = await invoke({
      tool: "event",
      purpose: "召回当前事件的合法选项、收益和代价",
    });
    strategy.event = structuredClone(event);
  }
  let comparison;
  if (
    scenario !== "BOSS_REWARD" &&
    state.scene === "card_selection" &&
    state.data.isCardReward === true
  ) {
    comparison = await invoke({
      tool: "compareRewards",
      purpose: "比较选牌与可行路线",
    });
    strategy.comparison = comparison;
  }
  // With a tent, keep proceed out of the model choices while usable options remain.
  const remaining = strategy.rest?.tent
    ? strategy.rest.choices.filter((c) => c.ready !== false)
    : [];
  const decisionState = remaining.length
    ? {
        ...state,
        actions: state.actions.filter((a) =>
          remaining.some((c) => c.actionId === a.id),
        ),
      }
    : state;
  const check = (answer) =>
    validate(answer, decisionState, routes, strategy.plan);
  const answer = await policy.plan({
    precomputed,
    rewardHistory: memory.rewardHistory,
    check,
    routes,
    state: decisionState,
    strategy,
    invoke,
    deckUsage,
    shopReports: reports,
    started,
  });
  const { pick, profile } = await span(
    "Validate",
    { actionId: answer?.decision?.actionId },
    () => check(answer),
  );
  if (scenario) profile.version = previousVersion + 1;
  if (profile.routePath?.length) {
    const prior = strategy.plan?.routePath;
    const inherited =
      prior &&
      JSON.stringify(prior) === JSON.stringify(profile.routePath) &&
      state.agent !== "Map";
    if (!inherited) profile.routeBaseline = reuse.baseline(state);
    else if (
      memory.activePlan?.routeBaseline &&
      !profile.situationReview?.strategyChanged
    ) {
      const old = memory.activePlan.routeBaseline;
      const here = reuse.key(state.currentCoord ?? state.actMap?.currentCoord);
      if (
        here &&
        (here === old.origin || memory.activePlan.routePath.includes(here))
      )
        profile.routeBaseline = { ...old, origin: here };
    }
  }
  if (reports.Shop && pick.cmd.type === "shop_buy") {
    const data = reports.Shop.data;
    const plan = require("../agents/shop/catalog").checkDecision(
      data,
      profile.decision,
    );
    if (plan.error) throw Error("购物计划无效：" + plan.error);
    data.selected = plan;
  }
  return {
    pick,
    ranked: state.actions,
    policy: "llm",
    reason: profile.decision.reason,
    usage: answer.usage,
    ms: Date.now() - started,
    planning: {
      phase: scenario,
      notificationRevisions: Object.fromEntries(
        ["DECK", "RELIC"]
          .filter(
            (key) =>
              strategy.situation?.channels?.[key]?.added &&
              memory.situation.channels[key].revision != null,
          )
          .map((key) => [key, memory.situation.channels[key].revision]),
      ),
      ...(answer.rewardAudit ? { rewardAudit: answer.rewardAudit } : {}),
      profile,
      comparison,
      reports,
      goal: profile.strategy.currentObjective,
      uncertainty: profile.decision.uncertainty,
      selected: {
        actionId: pick.id,
        path: profile.routePath,
        route: profile.routeLabel,
      },
      tentative: !profile.routeLabel,
      engine: "ReAct",
    },
  };
};
