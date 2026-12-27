const { span, scope } = require("../../tracing/trace.service");
const limits = require("../../evaluation/parameters/strategy");
const eligible = (s) =>
  require("../../coordination/decision-context").phase(s) !== "BOSS_REWARD" &&
  s.act === 3 &&
  s.scene === "card_selection" &&
  s.data?.isCardReward === true;
const instruction =
  '\n第三章奖励选牌提交时额外返回顶层 rewardIntent: {"purpose":"过渡|成长|协同|运转|针对|跳过","role":"输出|防御|其他","duplicates":[]}。purpose只选一项。仅主要补即时基础数值、无实质成长或可兑现协同时标过渡，附带效果需判断实际价值。duplicates 仅列已有且功能明显重复、边际收益低的牌名，每张一次。';
const key = (c) => c && c.row + ":" + c.col;
// Ranges over reachable paths to the first boss, excluding the current room.
function remaining(map) {
  if (!map?.bossCoord || !map.currentCoord) return null;
  const nodes = new Map(map.nodes?.map((n) => [key(n.coord), n]));
  const memo = new Map();
  function walk(k) {
    if (k === key(map.bossCoord))
      return [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ];
    if (memo.has(k)) return memo.get(k);
    memo.set(k, null);
    const paths = [];
    for (const c of nodes.get(k)?.children || []) {
      const n = nodes.get(key(c)),
        tail = walk(key(c));
      if (!tail) continue;
      const delta = [
        1,
        +/rest|休息/i.test(n?.type),
        +/shop|merchant|商店/i.test(n?.type),
        +/elite|精英/i.test(n?.type),
      ];
      paths.push(tail.map((pair, i) => pair.map((x) => x + delta[i])));
    }
    if (!paths.length) return null;
    const ranges = paths[0].map((_, i) => [
      Math.min(...paths.map((p) => p[i][0])),
      Math.max(...paths.map((p) => p[i][1])),
    ]);
    memo.set(k, ranges);
    return ranges;
  }
  const r = walk(key(map.currentCoord));
  return r && { steps: r[0], rests: r[1], shops: r[2], elites: r[3] };
}
function count(s, id) {
  return s.player.deck?.filter((c) => c.id === id).length;
}
class RewardHistory {
  picks = [];
  observe(s) {
    // A later heal must not restore a previously invalidated exemption.
    if (
      this.last?.role &&
      (s.player.hp < this.last.hp || s.floor - this.last.floor > 5)
    )
      this.last.role = undefined;
    const p = this.pending;
    if (p && s.act === 3 && Array.isArray(s.player.deck)) {
      if (count(s, p.id) > p.before) {
        this.picks = [...this.picks, p.transition].slice(-5);
        this.pending = null;
      } else if (s.floor !== p.floor || s.scene !== "card_selection")
        this.pending = null;
    }
    return { picks: [...this.picks], last: this.last };
  }
  remember(record) {
    if (!record) return;
    this.pending = record.id ? record : null;
    if (record.reviewed)
      this.last = {
        floor: record.floor,
        hp: record.hp,
        role: record.exempt,
        steps: record.steps,
      };
  }
}
function signals(s, history, intent, map) {
  if (!eligible(s) || intent?.purpose !== "过渡" || !Number.isFinite(s.floor))
    return [];
  const last = history?.last;
  if (last && s.floor - last.floor <= 3) return [];
  const near = map?.steps[1] <= 5;
  if (
    last?.role &&
    last.role === intent.role &&
    s.player.hp >= last.hp &&
    !(near && !(last.steps <= 5))
  )
    return [];
  const reasons = [];
  if (history?.picks?.slice(-5).filter(Boolean).length >= 2)
    reasons.push("最近五次拿牌已有两张过渡");
  const names = s.player.deck?.map((c) => c.name).filter(Boolean) || [];
  let matches = 0;
  if (Array.isArray(intent.duplicates))
    for (const name of intent.duplicates) {
      const i = names.indexOf(name);
      if (i >= 0) {
        names.splice(i, 1);
        matches++;
      }
    }
  if (matches >= 2) reasons.push("已有至少两张同功能牌");
  if (near) reasons.push("距首个Boss至多五步");
  return reasons;
}
async function finish(
  input,
  provider,
  answer,
  messages,
  usage,
  deadline,
  last,
) {
  const s = input.state;
  if (!eligible(s)) return { ...answer, usage };
  const pick = (a) => s.actions.find((x) => x.id === a.decision?.actionId)?.cmd;
  const map = remaining(s.actMap);
  const intent = answer.rewardIntent;
  const reasons =
    pick(answer)?.type === "select_card"
      ? signals(s, input.rewardHistory, intent, map)
      : [];
  const record = {
    floor: s.floor,
    hp: s.player.hp,
    steps: map?.steps[1],
    reasons,
  };
  const extra = JSON.stringify({
    reasons,
    remaining: map,
    initial: answer.decision,
    intent,
  });
  if (reasons.length) {
    record.status = "预算不足";
    if (
      !last &&
      Date.now() < deadline - limits.finalMs &&
      limits.tokens - usage.total_tokens >= limits.finalTokens &&
      messages[1].content.length + extra.length <= limits.contextChars
    ) {
      const review = [
        ...messages,
        {
          role: "user",
          content:
            "战略复核。停止工具调用，提交完整最终决策及rewardIntent。比较原选、跳过和其他候选，说明Boss胜利条件、近期具体生存威胁、血量药水金币与剩余火堆商店精英的机会成本，给出维持或改选依据。remaining为到首个Boss的可达范围，steps含Boss，未知勿猜。仅维持原选且确认仍有同类生存缺口时返回顶层 survivalGap 为输出或防御。" +
            extra,
        },
      ];
      record.reviewed = true;
      try {
        const revised = await span(
          "战略复核",
          { reasons, remaining: map },
          () =>
            provider.complete(
              review,
              AbortSignal.timeout(deadline - Date.now()),
              limits.tokens - usage.total_tokens,
            ),
        );
        for (const k of Object.keys(usage)) usage[k] += revised.usage?.[k] || 0;
        if (revised.calls?.length || !pick(revised)) throw Error("无效复核");
        input.check?.(revised);
        const same = revised.decision.actionId === answer.decision.actionId;
        if (
          same &&
          ["输出", "防御"].includes(intent.role) &&
          revised.survivalGap === intent.role
        )
          record.exempt = intent.role;
        record.status = same ? "维持" : "改选";
        answer = {
          ...revised,
          rewardIntent: revised.rewardIntent ?? (same ? intent : undefined),
        };
      } catch (e) {
        scope.getStore()?.active.check();
        if (e.name === "AbortError") throw e;
        for (const k of Object.keys(usage)) usage[k] += e.usage?.[k] || 0;
        record.status = "复核失败，保留原选";
      }
    }
  }
  const cmd = pick(answer);
  const id =
    cmd?.type === "select_card" &&
    (
      s.data.cards?.find((c) => c.index === cmd.cardIndex) ??
      s.data.cards?.[cmd.cardIndex]
    )?.id;
  if (id)
    Object.assign(record, {
      id,
      before: count(s, id),
      transition: answer.rewardIntent?.purpose === "过渡",
    });
  return { ...answer, usage, rewardAudit: record };
}
module.exports = {
  eligible,
  instruction,
  finish,
  RewardHistory,
  signals,
  remaining,
};
