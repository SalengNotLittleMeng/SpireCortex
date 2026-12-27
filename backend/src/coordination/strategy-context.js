// Project only the model input. Reports and route bindings stay authoritative.
function deckList(deck, instances) {
  const groups = new Map();
  for (const card of deck) {
    if (!card || typeof card !== "object") {
      groups.set(Symbol(), card);
      continue;
    }
    const { instanceId, ...facts } = card;
    const key = JSON.stringify(facts);
    if (!groups.has(key)) {
      const item = { ...facts, count: 0 };
      if (item.enchantmentId === "") delete item.enchantmentId;
      if (item.keywords?.length === 0) delete item.keywords;
      if (!instances && item.removable === true) delete item.removable;
      if (!instances && item.canUpgrade === true) delete item.canUpgrade;
      if (!instances && item.upgradeLevel === 0) delete item.upgradeLevel;
      if (item.variables && !Object.keys(item.variables).length)
        delete item.variables;
      groups.set(key, item);
    }
    const item = groups.get(key);
    item.count++;
    if (instanceId && (instances || card.removable === false))
      (item.instanceIds ??= []).push(instanceId);
  }
  return [...groups.values()];
}
function statuses(assessment) {
  return Object.fromEntries(
    Object.entries(assessment).map(([key, v]) => [
      key,
      v?.status != null ? { status: v.status } : v,
    ]),
  );
}
function comparisonSummary(comparison) {
  if (!Array.isArray(comparison?.groups)) return comparison;
  const paths = [],
    sources = [];
  function ref(list, value) {
    const i = list.indexOf(value);
    return i < 0 ? list.push(value) - 1 : i;
  }
  const groups = comparison.groups.map((group) => {
    if (!Array.isArray(group.routes)) return group;
    const { source, ...rest } = group;
    return {
      ...rest,
      ...(typeof source === "string"
        ? { sourceIndex: ref(sources, source) }
        : { source }),
      routes: group.routes.map((route) => {
        const { path, projection, ...details } = route;
        if (details.candidateId === group.candidateId)
          delete details.candidateId;
        if (Array.isArray(path) && path.every((x) => typeof x === "string"))
          details.pathIndex = ref(paths, path.join("→"));
        else details.path = path;
        return { ...details, projection };
      }),
    };
  });
  return { ...comparison, paths, sources, groups };
}
function targetNeeds(strategy, scene) {
  if (strategy.cardOperation || scene === "shop")
    return { upgrade: true, remove: true };
  if (scene === "rest") {
    const choices = strategy.rest?.choices;
    if (
      !choices?.length ||
      choices.some(
        (c) =>
          !["HEAL", "SMITH", "COOK", "LIFT", "DIG", "KINDLE"].includes(
            c.option,
          ),
      )
    )
      return { upgrade: true, remove: true };
    return {
      upgrade: choices.some((c) => c.option === "SMITH"),
      remove: choices.some((c) => c.option === "COOK"),
    };
  }
  if (scene === "event") {
    const options = strategy.event?.options;
    if (
      !options?.length ||
      options.some((o) => !o.description || o.unknown || o.unresolved)
    )
      return { upgrade: true, remove: true };
    const text = JSON.stringify(options);
    const other = /变化|变形|附魔|复制|transform|enchant|duplicate/i.test(text);
    return {
      upgrade: other || /升级|锻造|upgrade|smith/i.test(text),
      remove:
        other ||
        /移除|删除|删牌|失去.{0,6}牌|remove|purge|lose.card/i.test(text),
    };
  }
  return { upgrade: false, remove: false };
}
function projectStrategy(
  original,
  scene,
  needs = targetNeeds(original, scene),
) {
  const strategy = { ...original };
  const report = original.deckReport;
  if (report) {
    const deck = { ...report };
    strategy.deckReport = deck;
    delete deck.cached;
    if (!needs.upgrade) delete deck.upgrades;
    if (!needs.remove) delete deck.removal;
    if (deck.review) {
      const review = { ...deck.review };
      deck.review = review;
      if (!needs.upgrade || deck.upgrades?.length) delete review.upgrades;
      if (!needs.remove || deck.removal) delete review.removal;
      if (["map", "rewards"].includes(scene) && review.assessment)
        review.assessment = statuses(review.assessment);
    }
    if (deck.review?.assessment && original.plan?.strategy?.deck?.assessment) {
      const plan = original.plan;
      strategy.plan = {
        ...plan,
        strategy: {
          ...plan.strategy,
          deck: {
            ...plan.strategy.deck,
            assessment: statuses(plan.strategy.deck.assessment),
          },
        },
      };
    }
  }
  if (original.plan?.situationReview && original.situation?.reviews?.length) {
    const { situationReview, ...plan } = strategy.plan;
    strategy.plan = {
      ...plan,
      situationReview: {
        action: situationReview.action,
        acceptedRisks: situationReview.acceptedRisks,
        reviewConditions: situationReview.reviewConditions,
      },
    };
  }
  if (
    scene === "card_selection" &&
    !original.cardOperation &&
    original.comparison
  )
    strategy.comparison = comparisonSummary(original.comparison);
  return strategy;
}
function projectOptions(state, strategy, shop) {
  if (state.agent === "Map") return state.map?.availableNodes;
  if (shop)
    return shop.items.map(
      ({ actionId, id, name, type, cost, available, description }) => ({
        actionId,
        id,
        name,
        type,
        cost,
        available,
        description,
      }),
    );
  if (strategy.event)
    return { title: state.data.title, description: state.data.description };
  if (strategy.cardOperation) return { screen: state.data.screen };
  if (
    state.scene === "card_selection" &&
    state.data.isCardReward &&
    strategy.cardImpact?.rows?.length &&
    state.actions.every((a) =>
      strategy.cardImpact.rows.some(
        (r) => r.actionId === a.id && (r.skip || r.cards?.[0]?.id),
      ),
    )
  ) {
    const { cards, ...options } = state.data;
    return options;
  }
  return state.data;
}
function projectObservation(o) {
  if (o.tool === "compareRewards" && o.result?.groups)
    return { ...o, result: comparisonSummary(o.result) };
  if (o.tool === "deck" && Array.isArray(o.result?.cards))
    return {
      ...o,
      result: { ...o.result, cards: deckList(o.result.cards, true) },
    };
  return o;
}
function buildContext(input, round, last, observations) {
  const { state } = input;
  const {
    scene,
    act,
    floor,
    character,
    ascension,
    gameVersion,
    player,
    actions,
  } = state;
  const { hp, maxHp, gold, potions, relics } = player;
  const needs = targetNeeds(input.strategy, scene);
  const strategy = projectStrategy(input.strategy, scene, needs);
  const instances = needs.upgrade || needs.remove;
  const phase = require("./decision-context").phase(state);
  const payload = {
    round,
    last,
    scene,
    act,
    floor,
    character,
    ascension,
    gameVersion,
    player: {
      hp,
      maxHp,
      gold,
      potions,
      relics,
      deck: deckList(player.deck || [], instances),
    },
    strategy,
    actions,
    mapAvailable: Boolean(state.actMap || state.map),
    options: projectOptions(state, strategy, input.shopReports?.Shop?.data),
    observations: observations.map(projectObservation),
  };
  if (phase === "BOSS_REWARD") payload.mapAvailable = false;
  return require("./decision-context").project(payload, phase);
}
module.exports = { buildContext, deckList, projectStrategy, comparisonSummary };
