module.exports = class RulePolicy {
  name = "rule";
  choose({ ranked, strategy }) {
    return {
      id: ranked[0].id,
      reason: strategy.goal + "。按场景规则排序，同分取首项。",
    };
  }
};
