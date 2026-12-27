// 模拟结果作为战略评分的一项输入。分数是启发式偏好。
module.exports = function buildScenarios(ranked, reports, comparison) {
  const routes = reports.Map.data.routes;
  return ranked
    .flatMap((action) => {
      const option = reports.Event.data.options.find((o) => o.id === action.id);
      const alternatives = comparison?.groups.find(
        (g) => g.candidateId === action.id,
      );
      const available = (alternatives?.routes ?? routes).filter(
        (r) => !r.actionId || r.actionId === action.id,
      );
      // 已完成筛选的地图动作若没有入选，不能以空路线绕过风险评估。
      if (reports.Map.data.simulation && !available.length) return [];
      return (available.length ? available : [null]).map((route) => {
        const reasons = [];
        let score = action.score;
        const rest = reports.Rest?.data;
        if (rest) {
          const advice =
            rest.plans.find((p) => p.index === (route?.index ?? null)) ||
            rest.plans[0];
          const option = rest.choices.find((c) => c.actionId === action.id);
          if (option?.ready === false) {
            score = -100;
            reasons.push(option.benefit);
          }
          if (advice?.actionId === action.id) {
            score += 50;
            const checkpoint = route?.checkpoint;
            if (checkpoint) {
              const result =
                rest.choices.find((c) => c.actionId === action.id)?.kind ===
                "rest"
                  ? checkpoint.healed
                  : checkpoint.base;
              score -= Math.round((result?.risk || 0) * 40);
            }
            reasons.push(advice.reason);
          }
        }
        const impact = reports.CardImpact?.data.rows?.find(
          (c) => c.actionId === action.id,
        );
        // Only reward selection compares a free addition against skipping.
        // Shop prices and event side effects belong to their own decision layers.
        if (
          impact &&
          reports.CardImpact.data.rows.some((c) => c.skip) &&
          action.cmd.type === "select_card"
        ) {
          const direct = impact.cards[0]?.effects || {};
          const scarce = impact.conditions.some(
            (c) => c.status === "未识别到来源" || c.status === "仅药水临时提供",
          );
          if (scarce && !direct.damage && !direct.block && !direct.draw) {
            score = 0;
            reasons.push("缺少可持续的触发来源，优先保留当前牌组");
          } else if (
            impact.delta.noRecognizedBlock < 0 &&
            reports.Resources.data.safe
          ) {
            score = Math.max(score, 80);
            reasons.push("增加可识别的直接防御来源");
          } else if (
            impact.delta.noDrawSource < 0 &&
            !reports.Deck.data.drawSources
          ) {
            score = Math.max(score, 70);
            reasons.push("补充首个直接抽牌来源");
          }
        }
        if (impact) {
          const card = impact.cards[0];
          if (impact.skip) reasons.push("维持原牌组，不增加抽牌负担");
          else {
            reasons.push(
              ...impact.conditions.map((c) => c.name + " · " + c.status),
            );
            if (card?.note) reasons.push(card.note);
            if (impact.reviewDirection) reasons.push("复核构筑方向及启动条件");
          }
        }
        const upgrade = reports.Deck.data.upgrades?.findIndex(
          (c) => c.actionId === action.id,
        );
        if (upgrade >= 0) {
          score = 120 - upgrade;
          reasons.push(reports.Deck.data.upgrades[upgrade].reason);
        }
        if (route?.projection && !rest) {
          const { score: utility, risk } = route.projection;
          score += Math.round(utility - 100);
          reasons.push(
            route.category + " · 模拟死亡占比 " + (risk * 100).toFixed(1) + "%",
          );
        }
        if (option?.gold && route?.shop) {
          score += 20;
          reasons.push("金币可在商店转化");
        }
        if (option?.potion && route?.elite) {
          score += 12;
          reasons.push("药水可应对精英");
        }
        if (!rest && reports.Resources.data.safe && route?.elite) {
          score -= 20;
          reasons.push("生命偏低，精英风险增加");
        }
        if (option?.cardReward && reports.Deck.data.size <= 12) {
          score += 5;
          reasons.push("小卡组可通过选牌补强");
        }
        return {
          scenarioId: action.id + "-" + (route?.index ?? "pending"),
          actionId: action.id,
          label: action.label,
          path: route?.path,
          route: route?.type || "待地图可见",
          score,
          reasons,
        };
      });
    })
    .sort((a, b) => b.score - a.score);
};
