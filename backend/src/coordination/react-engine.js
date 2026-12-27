const limits = require("../evaluation/parameters/strategy");
const { span, scope } = require("../tracing/trace.service");
const audit = require("../agents/strategy/reward-audit");
const prompt = require("../agents/strategy/prompt");

const { buildContext } = require("./strategy-context");
module.exports = async function react(input, provider) {
  const { state, strategy, invoke } = input;
  const observations = [];
  const deadline = (input.started ?? Date.now()) + limits.timeout;
  const usage = { total_tokens: 0, prompt_tokens: 0, completion_tokens: 0 };
  for (const key of Object.keys(usage))
    usage[key] = input.deckUsage?.[key] || 0;
  const budget = {
    usage,
    deadline: deadline - limits.finalMs,
    tokenLimit: limits.tokens - limits.finalTokens,
  };
  let lastCost = 0;
  let finish = false;
  let corrected = false;
  if (
    state.scene === "shop" &&
    state.data.items?.length &&
    state.actions.some((a) => a.cmd.type === "shop_buy")
  ) {
    const args = {
      objective:
        strategy.plan?.strategy?.currentObjective?.slice(0, 240) ||
        "兼顾近期生存和长期构筑，寻找互补组合",
    };
    const result = await invoke(
      { tool: "analyzeShop", args, purpose: "首次商品与互补组合分析" },
      undefined,
      budget,
    );
    observations.push({ tool: "analyzeShop", args, result });
  }
  if (state.agent === "Map" && input.routes && state.actMap?.nodes?.length) {
    const result =
      input.precomputed ??
      (await invoke(
        { tool: "routes", purpose: "绑定本次地图合法动作与候选路线" },
        undefined,
        budget,
      ));
    observations.push({
      tool: "routes",
      result: {
        routes: result.routes.map(
          ({
            routeId,
            actionId,
            path,
            category,
            projection,
            elites,
            firstElite,
            rests,
          }) => ({
            routeId,
            actionId,
            path,
            category,
            elites,
            firstElite,
            rests,
            gain: projection?.gain,
            gold: projection?.gold,
            finalHp: projection?.finalHp,
            p10: projection?.p10,
            nearSteps: projection?.nearSteps,
            risk: projection?.risk,
            nearRisk: projection?.nearRisk,
          }),
        ),
      },
    });
  }
  for (let round = 1; round <= limits.rounds; round++) {
    // Reserve the final strategy call before dispatching more paid specialist work.
    const last =
      finish ||
      round === limits.rounds ||
      Date.now() >= budget.deadline ||
      usage.total_tokens + lastCost >= budget.tokenLimit;
    const context = buildContext(input, round, last, observations);
    // Compact older results only in the prompt. The underlying trace stays complete.
    let content = JSON.stringify(context);
    if (content.length > limits.contextChars) {
      const entries = [...context.observations.entries()].filter(
        ([, o]) =>
          JSON.stringify(o.result ?? null).length > 1000 && !o.result?.error,
      );
      // Keep the initial map comparison intact while trimming later tool results.
      if (state.agent === "Map" && entries[0]?.[1].tool === "routes")
        entries.push(entries.shift());
      for (const [i, o] of entries) {
        context.observations[i] = {
          tool: o.tool,
          summary: o.summary,
          result: {
            partial: true,
            excerpt: JSON.stringify(o.result ?? null).slice(0, 900),
          },
        };
        content = JSON.stringify(context);
        if (content.length <= limits.contextChars) break;
      }
    }
    const messages = [
      {
        role: "system",
        content:
          prompt +
          (strategy.phase
            ? "\n场景专用规则优先：" +
              require("./decision-context").instructions[strategy.phase]
            : "") +
          (strategy.energySupply
            ? "\n用energySupply及当前遗物纠正旧计划和缓存评价，黄金印可支付时区分战斗供能与商店预算。金币未知分别考虑3/4费。费用压力与单卡效率分别判断。"
            : "") +
          (strategy.rewardConstruction
            ? "\n比较跳过与各临时卡组，引用重要的加入代价和同类基准。不能仅因优于基础牌就抓，也不按均值硬性淘汰；检查样本数、附加效果、消耗和抽牌。oneCopy仅描述原有单张稀释，结合功能覆盖判断。energyEconomy按普通回合regular评估，起手抽数不同时另列opening。delta为加入减跳过。highCostConflictRate为至少两张≥2费牌合计超预算概率，maxPlayableCards与energyUtilization各自取最大张数和最大花费比例的均值。otherPlayable与actionsLost为抽到并打出候选后可再打张数及相对自由选择少打的总张数，null不可估。仅计固定可打费用，X费可弹性耗能，未知不当免费；忽略动态效果。不可将高利用率或整手超费直接判作缺能。按实际供能选择over3或over4，sealOfGoldTurns指不再消费时黄金印可支付回合数。"
            : "") +
          (audit.eligible(state) ? audit.instruction : "") +
          (last
            ? "\n现在是最后一轮。停止调用工具，依据已有信息立即提交完整决策 JSON。"
            : ""),
      },
      { role: "user", content },
    ];
    if (Date.now() >= deadline)
      throw Error("战略超时 · " + limits.timeout + " ms");
    if (usage.total_tokens >= limits.tokens)
      throw Error(
        "战略 Token 预算耗尽 · " + usage.total_tokens + "/" + limits.tokens,
      );
    if (content.length > limits.contextChars)
      throw Error("战略上下文超限 · " + content.length + " 字符");
    let parent;
    const answer = await span(
      "模型",
      {
        round,
        context,
        usedTokens: usage.total_tokens,
        tokenLimit: limits.tokens,
        remainingMs: deadline - Date.now(),
      },
      (id) => {
        parent = id;
        const remaining = deadline - Date.now();
        if (remaining < 1) throw Error("战略超时");
        return provider.complete(
          messages,
          AbortSignal.timeout(remaining),
          limits.tokens - usage.total_tokens,
        );
      },
    );
    for (const k of Object.keys(usage)) usage[k] += answer.usage?.[k] || 0;
    lastCost = answer.usage?.total_tokens || 0;
    if (!answer.calls?.length) {
      const shop = input.shopReports?.Shop?.data;
      const pick = state.actions.find(
        (a) => a.id === answer.decision?.actionId,
      );
      if (shop && pick?.cmd.type === "shop_buy") {
        const { error } = require("../agents/shop/catalog").checkDecision(
          shop,
          answer.decision,
        );
        if (error && !last) {
          observations.push({
            tool: "validatePurchasePlan",
            args: answer.decision,
            result: { error },
          });
          continue;
        }
      }
      if (input.check) {
        try {
          input.check(answer);
        } catch (error) {
          const routeError = error.message === "路线与当前动作不匹配";
          if (routeError && state.agent !== "Map") {
            const revised = structuredClone(answer);
            revised.strategy.route.routeId = null;
            input.check(revised);
            await span("RouteDiscarded", { error: error.message }, () => ({
              actionId: revised.decision.actionId,
            }));
            return audit.finish(
              input,
              provider,
              revised,
              messages,
              usage,
              deadline,
              last,
            );
          }
          if (last || corrected || error.message === "动作不在当前合法列表")
            throw error;
          corrected = true;
          const routes = [...input.routes].map(([routeId, r]) => ({
            routeId,
            actionId: r.candidateId ?? r.actionId,
          }));
          observations.push({
            tool: "validateDecision",
            result: {
              error: error.message,
              routes,
              instruction:
                "修正后重新提交完整决策；无对应路线时 routeId 填 null。",
            },
          });
          continue;
        }
      }
      return audit.finish(
        input,
        provider,
        answer,
        messages,
        usage,
        deadline,
        last,
      );
    }
    if (!Array.isArray(answer.calls) || answer.calls.length > 4 || last)
      throw Error("战略调用超限");
    for (const call of answer.calls) {
      scope.getStore()?.active.check();
      if (
        Date.now() >= budget.deadline ||
        usage.total_tokens >= budget.tokenLimit
      ) {
        finish = true;
        break;
      }
      const data = await invoke(call, parent, budget);
      observations.push({
        tool: call.tool,
        args: call.args,
        summary: answer.summary,
        result: data,
      });
    }
  }
};
