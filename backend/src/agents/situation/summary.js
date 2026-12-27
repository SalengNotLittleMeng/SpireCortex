// The strategy prompt needs the evidence, not five copies of the entire deck.
module.exports = function summary(data) {
  if (!data) return;
  const channels = {};
  for (const [key, c] of Object.entries(data.channels)) {
    if (key !== "HEALTH" && !c.pending && !c.accepted) continue;
    const e = c.pending;
    channels[key] = {
      priority: c.priority,
      reason: e?.reason,
      at: e?.floor,
      accepted: c.accepted,
      weights: c.history.map((x) => x.priority),
      lost: e?.lost,
      added: e?.added?.slice(0, 5),
      removed: e?.removed?.slice(0, 5),
    };
    if (key === "HEALTH")
      Object.assign(channels[key], {
        ...c.current,
        trend: c.trend,
        reviewLoss: c.reviewBase.hp - c.current.hp,
        strategyLoss: c.strategyBase.hp - c.current.hp,
        recentHp: c.history.map((x) => x.to.hp),
      });
  }
  return {
    channels,
    reviews: data.reviews.map((r) => ({
      floor: r.floor,
      action: r.action,
      categories: r.categories,
      reason: r.reason.slice(0, 120),
      reviewConditions: r.reviewConditions
        .slice(0, 2)
        .map((x) => x.slice(0, 80)),
    })),
  };
};
