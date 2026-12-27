const cfg = require("../evaluation/parameters/situation");
const { sample, detect } = require("../agents/situation/detect");
const { deck } = require("../evaluation/parameters/change-weights.json");
const { additions } = require("../agents/situation/change-impact");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const round = (n) => Math.round(n * 100) / 100;
// Net deterioration is measured from both baselines. KEEP only moves the review baseline.
function lossAt(anchor, hp) {
  const loss = Math.max(0, anchor.hp - hp);
  return {
    loss,
    step: Math.floor(
      loss /
        Math.min(
          anchor.max * cfg.maxLossStep,
          Math.max(1, anchor.hp * cfg.remainingLossStep),
        ),
    ),
  };
}
function trend(history) {
  const losses = history.slice(-3).map((e) => e.loss ?? 0);
  if (losses.some((n) => n > 0) && losses.some((n) => n < 0)) return "VOLATILE";
  const sum = losses.reduce((a, b) => a + b, 0);
  return sum > 0 ? "DETERIORATING" : sum < 0 ? "IMPROVING" : "STABLE";
}
// A missing or partial graph is not evidence that a planned rest disappeared.
function restUnavailable(graph, target) {
  if (!target || !graph?.currentCoord || !graph.nodes?.length) return false;
  const key = (c) => c.row + ":" + c.col;
  const nodes = new Map(graph.nodes.map((n) => [key(n.coord), n]));
  if (!nodes.has(target)) return false;
  const queue = [key(graph.currentCoord)],
    seen = new Set();
  while (queue.length) {
    const id = queue.pop();
    if (id === target) return false;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodes.get(id);
    if (!Array.isArray(node?.children)) return false;
    for (const coord of node.children) queue.push(key(coord));
  }
  return true;
}
class SituationMemory {
  constructor() {
    this.values = {};
    this.channels = {};
    this.reviews = [];
    this.audit = [];
  }
  observe(state) {
    const { scene, act, floor } = state;
    if (["main_menu", "game_over"].includes(scene)) return;
    if (this.act !== act) {
      this.path = null;
      delete this.values.ROUTE;
      delete this.channels.ROUTE;
    }
    this.act = act;
    this.floor = floor;
    const fighting = ["combat", "hand_select"].includes(scene);
    if (fighting && this.inCombat) return this.snapshot();
    this.inCombat = fighting;
    const next = sample(state, this.values);
    const previous = this.values;
    this.values = { ...previous, ...next };
    const changes = {};
    for (const [key, to] of Object.entries(next)) {
      const from = previous[key];
      if (from === undefined) {
        this.channels[key] = { history: [], reviewBase: to, strategyBase: to };
        if (key === "ROUTE" && this.path?.length && !this.path.includes(to))
          changes[key] = detect(key, from, to, this.values, this.path, scene);
        continue;
      }
      if (!same(from, to))
        changes[key] = detect(key, from, to, this.values, this.path, scene);
    }
    if (changes.ROUTE?.major) this.path = null;
    // Expiry is checked even on an unchanged HP snapshot, e.g. arriving at a rest site.
    for (const [key, c] of Object.entries(this.channels)) {
      const a = c.accepted;
      if (!a) continue;
      const expired =
        a.act !== act ||
        floor >= a.untilFloor ||
        restUnavailable(state.actMap, a.restCoord) ||
        changes.ROUTE?.major ||
        scene === "rest" ||
        this.values.HEALTH?.hp <= a.hpAtOrBelow;
      if (expired) {
        delete c.accepted;
        changes[key] ??= { reason: "风险补偿到期", base: 0.6 };
        changes[key].expired = true;
      }
    }
    for (const [key, event] of Object.entries(changes)) {
      const c = this.channels[key],
        last = c.history.at(-1),
        to = this.values[key],
        from = previous[key];
      const repeats =
        last?.reason === event.reason &&
        (!to?.tier || last.to?.tier === to.tier)
          ? last.repeats + 1
          : 0;
      if (key === "HEALTH") {
        const review = lossAt(c.reviewBase, to.hp),
          strategy = lossAt(c.strategyBase, to.hp);
        event.reviewLoss = review.loss;
        event.strategyLoss = strategy.loss;
        // Only crossing a new interval warrants escalation, not staying below it.
        if (
          review.step > lossAt(c.reviewBase, from.hp).step ||
          strategy.step > lossAt(c.strategyBase, from.hp).step
        )
          event.major = true;
        const recent = c.history.slice(-2);
        if (
          event.loss > 0 &&
          recent.length === 2 &&
          recent.every((e) => e.loss > 0) &&
          recent.reduce((s, e) => s + e.loss, event.loss) >= 0.15 * to.max
        )
          event.accelerating = true;
      }
      if (event.major || event.accelerating) delete c.accepted;
      if (key === "DECK" && event.added) {
        const count = additions(c.accumulationBase ?? c.reviewBase, to);
        if (count >= deck.additions && event.base < deck.accumulated) {
          event.base = deck.accumulated;
          event.reason = "累计新增" + count + "张牌";
        }
      }
      if (key === "DECK" || key === "RELIC") c.revision = (c.revision ?? 0) + 1;
      const decay = cfg.decay[key] ** repeats;
      const priority = round(
        Math.max(
          event.major ? 0.9 : 0,
          event.expired ? 0.6 : 0,
          event.accelerating ? 0.7 : 0,
          event.base * decay * (c.accepted ? 0.2 : 1),
        ),
      );
      const row = {
        act,
        floor,
        from,
        to,
        ...event,
        repeats,
        decay: round(decay),
        priority,
        reviewed: false,
      };
      c.history = [...c.history, row].slice(-cfg.history);
      this.audit.push({ category: key, ...row });
      // Preserve unacknowledged alarms through minor changes, but retire resolved warnings.
      if (
        !c.pending ||
        priority >= c.pending.priority ||
        event.loss < 0 ||
        (event.lost?.length === 0 &&
          (!c.pending.major || to.includes("FAIRY_IN_A_BOTTLE")))
      )
        c.pending = row;
    }
    return this.snapshot();
  }
  remember(plan) {
    if (plan.selected?.path?.length) this.path = [...plan.selected.path];
    const feedback = plan.profile?.situationReview;
    if (!feedback) return;
    const categories = [...new Set(feedback.categories)].filter(
      (k) => this.channels[k],
    );
    // 只确认已传入本次有效规划且版本仍一致的一次性通知。
    // 风险补偿、血线和药水等必须由模型明确复核。
    const acknowledged = [];
    for (const key of ["DECK", "RELIC"]) {
      const c = this.channels[key];
      const sent = plan.notificationRevisions?.[key];
      if (sent != null && sent !== c?.revision) {
        const index = categories.indexOf(key);
        if (index >= 0) categories.splice(index, 1);
        continue;
      }
      if (
        sent != null &&
        c?.pending?.added &&
        !c.pending.expired &&
        !c.accepted &&
        !categories.includes(key)
      )
        acknowledged.push(key);
    }
    if (!categories.length && !acknowledged.length) return;
    const review = {
      ...feedback,
      acknowledged,
      categories,
      act: this.act,
      floor: this.floor,
    };
    this.reviews = [...this.reviews, review].slice(-cfg.reviews);
    this.audit.push(review);
    if (feedback.strategyChanged)
      for (const c of Object.values(this.channels)) delete c.accepted;
    for (const key of [...categories, ...acknowledged]) {
      const c = this.channels[key];
      if (key === "DECK") {
        // 仅送达的小变化仍参与后续累计，明确复核、达到阈值或重规划后重置。
        if (
          categories.includes(key) ||
          feedback.strategyChanged ||
          c.pending?.priority >= deck.accumulated
        )
          c.accumulationBase = this.values[key];
        else c.accumulationBase ??= c.reviewBase;
      }
      c.reviewBase = this.values[key];
      if (feedback.strategyChanged) c.strategyBase = this.values[key];
      for (const row of c.history)
        if (!row.reviewed) {
          row.reviewed = true;
          row.strategyChanged = feedback.strategyChanged;
        }
      delete c.pending;
      delete c.accepted;
      const a = feedback.acceptedRisks.find((a) => a.category === key);
      if (
        a &&
        a.untilFloor > this.floor &&
        a.untilFloor <= this.floor + 5 &&
        this.values.HEALTH?.hp > a.hpAtOrBelow
      )
        c.accepted = { ...a, act: this.act };
    }
  }
  snapshot() {
    const channels = {};
    for (const [key, c] of Object.entries(this.channels)) {
      channels[key] = {
        ...c,
        current: this.values[key],
        priority: c.pending?.priority ?? 0,
      };
      if (key === "HEALTH") channels[key].trend = trend(c.history);
    }
    return structuredClone({ channels, reviews: this.reviews });
  }
}
module.exports = SituationMemory;
