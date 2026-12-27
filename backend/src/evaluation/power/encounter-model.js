const { encounters, exponent, minPower, lossSpread } = require("../parameters");

function sample(kind, absolutePower, baseline, u, damage) {
  const relative = Math.max(minPower, absolutePower / baseline);

  const bins = damage?.[kind]?.quantiles;
  const loss = bins
    ? bins[Math.floor(u * bins.length)]
    : encounters[kind][0] * (1 + lossSpread * (2 * u - 1));
  return Math.round(loss / Math.pow(relative, exponent));
}
module.exports = { sample };
