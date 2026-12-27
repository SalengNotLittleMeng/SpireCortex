const round = (n) => Number(n.toFixed(5));
const fixed = (c) => Number.isInteger(c.cost) && c.cost >= 0;
const has = (c, re) => c.keywords?.some((x) => re.test(x));

// Count unordered hands exactly. Bucket 5 represents any sum above four.
// Unknown/X costs contribute zero: this yields a lower bound, not a play policy.
function hand(deck, opening) {
  const n = deck.length,
    draw = Math.min(n, opening);
  if (!n) return null;
  const ways = Array.from({ length: draw + 1 }, () => Array(6).fill(0));
  ways[0][0] = 1;
  let unknown = 0;
  for (const card of deck) {
    const payable = !has(card, /^(Unplayable|不能被打出|无法打出)$/i);
    const cost = payable && fixed(card) ? card.cost : 0;
    if (payable && !fixed(card)) unknown++;
    for (let count = draw; count > 0; count--) {
      for (let sum = 0; sum <= 5; sum++)
        ways[count][Math.min(5, sum + cost)] += ways[count - 1][sum];
    }
  }
  const bins = ways[draw],
    total = bins.reduce((a, b) => a + b, 0);
  return {
    oneCopy: round(draw / n),
    over3: round((bins[4] + bins[5]) / total),
    over4: round(bins[5] / total),
    unknown,
  };
}
function stats(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return {
    n,
    mean: round(sorted.reduce((a, b) => a + b, 0) / n),
    median: round(
      (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    ),
  };
}
function basic(c) {
  return (
    /^(STRIKE|DEFEND)(?:_SILENT|_IRONCLAD|_REGENT|_DEFECT|_NECROBINDER)?$/.test(
      c.id,
    ) &&
    !c.level &&
    !c.enchantment
  );
}
// Compare each observable function independently. Free effects have their own
// cohort. A conditional or missing numerical effect is not a zero-valued card.
function measurements(card) {
  if (!fixed(card)) return [];
  const effects = { ...card.effects };
  // Only literal fixed counts; conditional hits like Flechettes stay unscored.
  const repeated = card.description
    ?.trim()
    .match(/^(?:奇巧。\s*)?(?:随机对敌人)?造成(\d+)点伤害(\d+)次。$/);
  if (repeated) effects.damage = Number(repeated[1]) * Number(repeated[2]);
  if (card.generated?.costEach === 0)
    effects.damage = card.generated.totalDamage;
  return Object.entries(effects)
    .filter(([, v]) => v > 0)
    .map(([key, value]) => {
      const target =
        card.generated && key === "damage" ? "AnyEnemy" : card.target;
      const scope = ["damage", "weak"].includes(key)
        ? ":" + (target || "unknown")
        : "";
      return {
        key: key + scope + (card.cost ? "/energy" : "/free"),
        value: value / (card.cost || 1),
      };
    });
}
module.exports = function marginal(deck, opening = 5) {
  const groups = new Map();
  for (const c of deck) {
    for (const { key, value } of measurements(c)) {
      if (!groups.has(key)) groups.set(key, { all: [], built: [] });
      const group = groups.get(key);
      group.all.push(value);
      if (!basic(c) && !["Curse", "Status"].includes(c.type))
        group.built.push(value);
    }
  }
  const baseline = hand(deck, opening);
  function evaluate(card) {
    const after = hand([...deck, card], opening);
    const relativeQuality = {};
    for (const { key, value } of measurements(card)) {
      const group = groups.get(key);
      relativeQuality[key] = {
        value: round(value),
        all: stats(group?.all || []),
        built: stats(group?.built || []),
      };
    }
    const change = {};
    if (baseline)
      for (const k of ["oneCopy", "over3", "over4"])
        change[k] = round(after[k] - baseline[k]);
    return {
      relativeQuality,
      entryCost: {
        after,
        change,
        setupEnergy:
          card.type === "Power" ? (fixed(card) ? card.cost : null) : 0,
        exhaust: !!has(card, /^(Exhaust|消耗)$/i),
      },
    };
  }
  return { baseline, evaluate };
};
