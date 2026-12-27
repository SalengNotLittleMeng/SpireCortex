const { randomUUID } = require("node:crypto");
const config = require("../evaluation/parameters/strategy");
// Observations and recommendations are separate. Only observed HP changes are facts.
module.exports = class RunMemory {
  constructor() {
    this.reset();
  }
  reset() {
    this.mapMemory = new (require("./act-map"))();
    this.situation = new (require("./situation-memory"))();
    this.tracker = new (require("../agents/deck/tracker"))();
    this.runId = randomUUID();
    this.history = [];
    this.rewardHistory =
      new (require("../agents/strategy/reward-audit").RewardHistory)();
    this.sourceEvent = undefined;
    this.activePlan = null;
    this.previousAdvice = this.initialHp = this.report = this.last = undefined;
  }
  observe(state) {
    const { scene, act, floor, player } = state;
    if (
      scene === "main_menu" ||
      (this.last?.scene === "game_over" && scene !== "game_over") ||
      act < this.last?.act ||
      (act === this.last?.act &&
        floor < this.last?.floor &&
        scene !== "unknown")
    )
      this.reset();
    if (scene === "event")
      this.sourceEvent = {
        act,
        floor,
        title: state.data?.title,
        options: state.data?.options,
      };
    else if (
      scene !== "card_selection" ||
      this.sourceEvent?.floor !== floor ||
      this.sourceEvent?.act !== act
    )
      this.sourceEvent = undefined;
    this.mapMemory.observe(state);
    const entry = {
      act,
      floor,
      scene,
      hp: player.hp,
      gold: player.gold,
      cards: player.deck?.length,
      relics: player.relics?.length,
    };
    let trigger = !this.last
      ? "首次观察"
      : act !== this.last.act
        ? "章节变化"
        : entry.relics !== this.last.relics
          ? "遗物变化"
          : entry.cards !== this.last.cards
            ? "卡组变化"
            : "场景决策";
    if (scene === "combat") this.initialHp ??= player.hp;
    if (
      this.initialHp != null &&
      !["combat", "hand_select"].includes(scene) &&
      Number.isFinite(player.hp)
    ) {
      this.report = { loss: this.initialHp - player.hp };
      entry.netLoss = this.report.loss;
      this.initialHp = undefined;
      if (entry.netLoss >= config.largeLoss) trigger = "战斗净损血过高";
    }
    if (
      this.last?.scene === scene &&
      this.last.floor === floor &&
      this.last.netLoss != null
    )
      entry.netLoss = this.last.netLoss;
    if (JSON.stringify(entry) !== JSON.stringify(this.last)) {
      this.last = entry;
      this.history.push(entry);
      this.history = this.history.slice(-config.history);
    }
    return {
      situation: this.situation.observe(state),
      tracking: this.tracker.observe(state),
      sourceEvent: this.sourceEvent,
      runId: this.runId,
      rewardHistory: this.rewardHistory.observe(state),
      activePlan: structuredClone(this.activePlan),
      trigger,
      history: structuredClone(this.history),
      previousAdvice: this.previousAdvice,
      report: this.report,
    };
  }
  remember(plan, id) {
    this.rewardHistory.remember(plan.rewardAudit);
    this.situation.remember(plan);
    this.tracker.remember(plan.reports?.Deck?.data?.removal);
    if (plan.profile) this.activePlan = structuredClone(plan.profile);
    this.previousAdvice = {
      goal: plan.goal,
      snapshotId: id,
      tentative: plan.tentative,
      route: plan.selected?.route,
      version: (this.previousAdvice?.version || 0) + 1,
    };
  }
};
