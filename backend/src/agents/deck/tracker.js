const defaults = require("../../evaluation/parameters/removal.json");
for (const key of ["positiveForcedEvents", "forcedEvents"]) {
  if (
    !Array.isArray(defaults[key]) ||
    defaults[key].some(
      (r) =>
        typeof r?.eventId !== "string" ||
        !r.eventId.trim() ||
        !Array.isArray(r.cardIds) ||
        !r.cardIds.length ||
        r.cardIds.some((id) => typeof id !== "string" || !id.trim()),
    )
  )
    throw Error("Invalid removal.json: " + key);
}

// Exact event + result pairs. Event-only matching requires an explicit "*".
function matches(rules, eventId, id) {
  return (
    Boolean(eventId) &&
    rules.some(
      (r) =>
        r.eventId === eventId &&
        (r.cardIds.includes(id) || r.cardIds.includes("*")),
    )
  );
}
module.exports = class Tracker {
  constructor(config = defaults) {
    this.config = config;
    this.cards = new Map();
    this.initial = true;
    this.preference = "STRIKE_FIRST";
  }
  observe(state) {
    const { deck } = state.player;
    if (
      !Array.isArray(deck) ||
      !deck.length ||
      deck.some((c) => !c.id || !c.instanceId) ||
      new Set(deck.map((c) => c.instanceId)).size !== deck.length
    )
      return null;
    const same = this.floor === state.floor && this.act === state.act;
    const eventId = state.eventId || (same ? this.eventId : null);
    const current = new Map();
    const added = [],
      removed = [],
      upgraded = [];
    const ids = new Set(deck.map((c) => c.instanceId));
    for (const [id, record] of this.cards)
      if (!ids.has(id)) removed.push(record);
    // A reload replaces every object. Treat it as a new baseline, not a mass transform.
    if (this.cards.size > 1 && removed.length === this.cards.size) {
      this.initial = true;
      removed.length = 0;
    }
    for (const c of deck) {
      const { id, instanceId } = c;
      const old = this.cards.get(instanceId);
      const level = c.upgradeLevel || 0;
      if (old?.id === id) {
        if (level !== old.level) {
          old.upgrades.push({ floor: state.floor, from: old.level, to: level });
          old.level = level;
          upgraded.push(instanceId);
        }
        current.set(instanceId, old);
        continue;
      }
      if (old) removed.push(old);
      const picked = same && this.rewardIds?.has(id);
      const transform = same && this.transform;
      const positive =
        !this.initial &&
        !picked &&
        !transform &&
        matches(this.config.positiveForcedEvents, eventId, id);
      const source = this.initial
        ? "OBSERVED"
        : picked
          ? "REWARD"
          : transform
            ? "TRANSFORM"
            : positive
              ? "POSITIVE_EVENT"
              : matches(this.config.forcedEvents, eventId, id)
                ? "FORCED_EVENT"
                : eventId && removed.length
                  ? "EVENT_REPLACEMENT"
                  : eventId
                    ? "EVENT_UNKNOWN"
                    : same && this.shop
                      ? "SHOP"
                      : "UNKNOWN";
      const record = {
        id,
        instanceId,
        name: c.name || id,
        source,
        level,
        upgrades: [],
        floor: this.initial ? null : state.floor,
        eventId: this.initial ? null : eventId,
        pending: [
          "TRANSFORM",
          "FORCED_EVENT",
          "EVENT_REPLACEMENT",
          "EVENT_UNKNOWN",
        ].includes(source),
      };
      current.set(instanceId, record);
      if (!this.initial) added.push(record);
    }
    this.cards = current;
    this.initial = false;
    this.floor = state.floor;
    this.act = state.act;
    this.eventId = eventId;
    this.shop = state.scene === "shop";
    this.transform = state.data?.screen === "NDeckTransformSelectScreen";
    this.rewardIds = state.data?.isCardReward
      ? new Set(state.data.cards?.map((c) => c.id))
      : null;
    const records = [...current.values()];
    return structuredClone({
      records,
      added,
      removed,
      upgraded,
      preference: this.preference,
      preferenceReason: this.preferenceReason,
    });
  }
  remember(plan) {
    if (!plan) return;
    this.preference = plan.preference;
    this.preferenceReason = plan.preferenceReason;
    for (const item of plan.resolved) {
      const record = this.cards.get(item.instanceId);
      if (!record || record.id !== item.id) continue;
      record.pending = false;
      record.reason = item.reason;
    }
  }
};
