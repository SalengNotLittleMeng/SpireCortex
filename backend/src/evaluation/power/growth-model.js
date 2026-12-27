const { growth } = require("../parameters");
/** 只有实际领取奖励、升级或购买才增加战力。u 是 [0,1) 随机样本。 */
function sample(kind, u) {
  const [mean, width] = growth[kind];
  return mean + width * (2 * u - 1);
}
module.exports = { sample };
