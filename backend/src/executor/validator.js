const key = require("../core/state-key"),
  normalize = require("../core/normalize");
module.exports = function validate(snapshot, raw, last) {
  if (
    snapshot.replay ||
    !snapshot.decision ||
    key(raw) !== key(snapshot.raw) ||
    key(raw) === last
  )
    throw Error("局面已变化或操作已发送");
  const action = normalize(raw).actions.find(
    (a) => a.id === snapshot.decision.pick.id,
  );
  if (
    !action ||
    JSON.stringify(action.cmd) !== JSON.stringify(snapshot.decision.pick.cmd)
  )
    throw Error("动作不匹配");
  return action.cmd;
};
