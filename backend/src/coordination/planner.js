const { span, scope } = require("../tracing/trace.service");
const runTeam = require("./deep-team");
const buildScenarios = require("./plan");
module.exports = class Planner {
  constructor(specialists, strategist) {
    this.strategist = strategist;
    this.specialists = specialists;
  }
  async decide(agent, state, strategy, policy) {
    if (policy.name === "llm") {
      const collected = {},
        start = Date.now();
      try {
        return await require("./model-planner")(
          state,
          strategy,
          policy,
          this.specialists,
          collected,
        );
      } catch (error) {
        scope.getStore()?.active.check();
        if (!policy.provider) throw error;
        const recovered = require("../agents/shop/recover")(state, collected);
        await span("Fallback", { error: error.message }, () => ({
          policy: "rule",
          shopCandidate: recovered?.pick?.id,
        }));
        if (recovered) return { ...recovered, ms: Date.now() - start };
        return this.decide(
          agent,
          state,
          this.strategist.rules(state, strategy),
          { name: "rule" },
        );
      }
    }
    const bossReward =
      require("./decision-context").phase(state) === "BOSS_REWARD";
    if (bossReward) {
      state = { ...state, actMap: undefined, map: undefined };
      strategy = { ...strategy, safe: false, goal: "比较长期构筑与跳过" };
    }
    const started = Date.now();
    state = {
      ...state,
      combatPower: await this.specialists.Deck.powerProfile(state),
    };
    const ranked = state.actions
      .map((action) => ({
        ...action,
        score: agent.score(action, state, strategy),
      }))
      .sort((a, b) => b.score - a.score);
    await span("Batch", { agents: Object.keys(this.specialists) }, () => ({
      profile: state.combatPower,
    }));
    return runTeam(this.specialists, { state, strategy }, async (reports) => {
      reports.Deck.data.removal = require("../agents/deck/removal").plan(
        state,
        strategy.tracking,
      );
      if (state.scene === "rest") {
        const restStarted = Date.now();
        const data = await span("Rest", {}, () =>
          agent.analyze({
            state,
            map: reports.Map.data,
            deck: reports.Deck.data,
          }),
        );
        reports.Rest = { name: "Rest", data, ms: Date.now() - restStarted };
      }
      const start = Date.now();
      const impact = require("../evaluation/cards").compare(state);
      if (impact)
        reports.CardImpact = {
          name: "CardImpact",
          data: impact,
          ms: Date.now() - start,
        };
      const choices = require("../agents/deck/candidates")(state);
      const comparison =
        !bossReward && choices.length
          ? await span("compareRewards", {}, () =>
              this.specialists.Map.compare(state, choices),
            )
          : undefined;
      const scenarios = await span("Candidates", { ranked }, () =>
        buildScenarios(ranked, reports, comparison),
      );
      const tentative = !reports.Map.data.routes.length;
      const choice = await this.strategist.plan(
        { state, strategy, reports, scenarios },
        policy,
      );
      const selected = scenarios.find((s) => s.scenarioId === choice.id);
      if (!selected || typeof choice.reason !== "string")
        throw Error("战略方案无效，拒绝执行");
      const pick = ranked.find((a) => a.id === selected.actionId);
      const goal =
        typeof choice.goal === "string" ? choice.goal : strategy.goal;
      return {
        pick,
        ranked,
        reason: choice.reason,
        policy: policy.name,
        usage: choice.usage,
        ms: Date.now() - started,
        planning: {
          reports,
          scenarios,
          comparison,
          selected,
          goal,
          uncertainty:
            typeof choice.uncertainty === "string"
              ? choice.uncertainty
              : undefined,
          tentative,
          engine: "Deep Agents",
        },
      };
    });
  }
};
