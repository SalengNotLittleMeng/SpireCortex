// 只重排已知请求结构。选项、工具历史及牌组等数组的顺序有决策含义。
const priority = [
  "objective",
  "gameVersion",
  "character",
  "ascension",
  "context",
  "act",
  "deck",
  "relics",
  "protectedCards",
  "build",
  "removalCandidates",
  "metrics",
  "previous",
  "strategy",
  "player",
  "scene",
  "floor",
  "state",
  "options",
  "candidates",
  "actions",
  "round",
  "last",
  "observations",
];
const rank = new Map(priority.map((key, i) => [key, i]));
function ordered(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const keys = Object.keys(value).sort((a, b) => {
    const diff =
      (rank.get(a) ?? rank.get("previous")) -
      (rank.get(b) ?? rank.get("previous"));
    return diff || (a < b ? -1 : a > b ? 1 : 0);
  });
  return Object.fromEntries(keys.map((k) => [k, value[k]]));
}
module.exports = function orderMessages(messages) {
  return messages.map((message) => {
    if (
      message.role !== "user" ||
      typeof message.content !== "string" ||
      !message.content.startsWith("{")
    )
      return message;
    let body;
    try {
      body = JSON.parse(message.content);
    } catch {
      return message;
    }
    // 专项评估已由各自模板按固定顺序构造，只整理多轮规划和状态请求。
    if (!Object.hasOwn(body, "round") && !Object.hasOwn(body, "state"))
      return message;
    for (const key of ["context", "player", "state", "strategy"]) {
      if (Object.hasOwn(body, key)) body[key] = ordered(body[key]);
    }
    if (body.state?.player) body.state.player = ordered(body.state.player);
    return { ...message, content: JSON.stringify(ordered(body)) };
  });
};
