const guard = require("./removal-guard");
const config = require("../../evaluation/parameters/removal.json");

function isRemoval(state) {
  const d = state.data;
  return (
    state.scene === "card_selection" &&
    d?.promptKey === "TO_REMOVE" &&
    !d.isCardReward &&
    d.maxSelect === 1
  );
}

// Scan once. Only actual selection screens require a legal action for the exact copy.
function plan(state, tracking, review) {
  const decision = review?.preferenceReason?.trim() ? review : tracking;
  const preference = decision?.preference || "STRIKE_FIRST";
  const preferenceReason = decision?.preferenceReason;
  const reasons = new Map(
    (review?.exceptions || []).map((x) => [x.instanceId, x.reason.trim()]),
  );
  const resolved = [],
    exceptions = [],
    sources = [];
  const flagged = new Map();
  for (const r of tracking?.records || []) {
    if (r.eventId || r.source === "TRANSFORM")
      sources.push({ eventId: r.eventId, id: r.id, source: r.source });
    if ((!r.pending && !r.reason) || !guard.eligible(state, r)) continue;
    const reason = review ? reasons.get(r.instanceId) : r.reason;
    const item = { instanceId: r.instanceId, id: r.id, reason: reason || null };
    if (review) resolved.push(item);
    if (reason) {
      flagged.set(r.instanceId, item);
      exceptions.push(item);
    }
  }
  const selecting = isRemoval(state);
  const actions = new Map(
    (state.actions || [])
      .filter((a) => a.cmd?.type === "select_card")
      .map((a) => [a.cmd.cardIndex, a.id]),
  );
  const legal = new Map();
  if (selecting)
    for (const [i, c] of (state.data.cards || []).entries()) {
      const index = c.index ?? i;
      if (c.instanceId && guard.allowed(c) && actions.has(index))
        legal.set(c.instanceId, { id: c.id, actionId: actions.get(index) });
    }
  const first = preference === "DEFEND_FIRST" ? "DEFEND" : "STRIKE";
  const buckets = [];
  for (const c of state.player.deck || []) {
    const { id, instanceId } = c;
    const choice = legal.get(instanceId);
    if (!id || !guard.allowed(c) || (selecting && choice?.id !== id)) continue;
    const exception = flagged.get(instanceId);
    let rank, reason;
    if (config.persistentCurses.includes(id)) {
      rank = 0;
      reason = "可移除的持续诅咒";
    } else if (exception?.id === id) {
      rank = 1;
      reason = exception.reason;
    } else {
      const basic =
        /^(STRIKE|DEFEND)(?:_SILENT|_IRONCLAD|_REGENT|_NECROBINDER|_DEFECT)?$/.exec(
          id,
        );
      if (!basic || preference === "KEEP_BASICS" || c.enchantmentId) continue;
      rank = 2 + (basic[1] === first ? 0 : 1) + (c.upgradeLevel > 0 ? 2 : 0);
      reason = preferenceReason || "优先未升级基础牌，同级先删打击";
    }
    (buckets[rank] ??= []).push({
      id,
      instanceId,
      name: c.name || id,
      reason,
      actionId: choice?.actionId,
      priority: rank,
    });
  }
  return {
    preference,
    preferenceReason,
    exceptions,
    resolved,
    sources,
    recommended: buckets.find(Boolean)?.[0] || null,
    targets: buckets.flat().slice(0, 2),
  };
}
module.exports = { plan, isRemoval };
