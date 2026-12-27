const { z } = require("zod");
const objective = "MAXIMIZE_RUN_WIN_RATE";
const text = z.string().trim().min(1).max(500);
const list = z.array(text).max(8);
const assessment = z.object({ status: text, evidence: list, concerns: list });
const deck = z.object({
  assessment: z.object({
    damage: assessment,
    defense: assessment,
    startup: assessment,
    consistency: assessment,
    ceiling: assessment,
  }),
  currentProblems: list,
  developmentPriorities: list,
  acceptableTradeoffs: list,
});
const category = z.enum(
  Object.keys(require("../../evaluation/parameters/situation").decay),
);
const feedback = z
  .object({
    action: z.enum(["KEEP", "ADAPT", "REVIEW", "REPLAN"]),
    categories: z.array(category).max(6),
    reason: text,
    acceptedRisks: z
      .array(
        z.object({
          category,
          untilFloor: z.number().int().nonnegative(),
          hpAtOrBelow: z.number().int().nonnegative(),
          compensation: text,
          restCoord: z
            .string()
            .regex(/^\d+:\d+$/)
            .optional(),
        }),
      )
      .max(6)
      .default([]),
    reviewConditions: list.default([]),
    strategyChanged: z.boolean(),
  })
  .refine(
    (r) =>
      r.strategyChanged === (r.action === "REPLAN") &&
      r.acceptedRisks.every((a) => r.categories.includes(a.category)),
  );
const submission = z.object({
  situationReview: feedback.optional(),
  decision: z.object({
    actionId: text,
    purchaseIds: z.array(text).min(1).max(16).optional(),
    reason: text,
    uncertainty: text.optional(),
  }),
  strategy: z.object({
    currentObjective: text,
    validUntil: text,
    deck,
    route: z.object({
      routeId: text.nullable().default(null),
      milestone: text,
    }),
    resources: z.object({
      goldReserve: z.number().int().min(0).max(9999).nullable(),
      potions: text,
      hp: text,
    }),
    risk: text,
  }),
  monitoring: z.object({
    hypotheses: z
      .array(
        z.object({
          claim: text,
          status: z.enum(["PENDING", "CONFIRMED", "REJECTED"]),
          evidence: text,
        }),
      )
      .max(8),
    reviewConditions: list.min(1),
  }),
});

// A route is only selectable if a tool returned it for this snapshot.
function validate(answer, state, routes, previous) {
  const parsed = submission.safeParse(answer);
  if (!parsed.success)
    throw Error("战略档案字段无效 · " + parsed.error.issues[0].path.join("."));
  const { decision, strategy, monitoring } = parsed.data;
  const pick = state.actions.find((a) => a.id === decision.actionId);
  if (!pick) throw Error("动作不在当前合法列表");
  if (require("../deck/removal-guard").unsafe(state, parsed.data))
    throw Error("建议包含不可删除的牌，请只使用当前合法删牌目标");
  const id = strategy.route.routeId;
  const route = id === null ? null : routes.get(id);
  if (
    id !== null &&
    (!route ||
      (route.candidateId && route.candidateId !== pick.id) ||
      (state.agent === "Map" && route.actionId !== pick.id))
  )
    throw Error("路线与当前动作不匹配");
  // A null route in a non-map decision does not invalidate a compatible observed path.
  const keep =
    !route &&
    state.agent !== "Map" &&
    previous?.act === state.act &&
    !parsed.data.situationReview?.strategyChanged;
  // A registered ID is ephemeral. The next snapshot can only reuse coordinates.
  strategy.route.routeId = null;
  return {
    pick,
    profile: {
      decision,
      strategy,
      monitoring,
      ...(parsed.data.situationReview
        ? { situationReview: parsed.data.situationReview }
        : {}),
      objective,
      version: (previous?.version || 0) + 1,
      act: state.act ?? null,
      floor: state.floor ?? null,
      routePath: route?.path ?? (keep ? (previous?.routePath ?? null) : null),
      routeLabel: route?.type ?? (keep ? (previous?.routeLabel ?? null) : null),
    },
  };
}
function context(memory) {
  const plan = structuredClone(memory.activePlan ?? null);
  if (plan?.strategy?.route) plan.strategy.route.routeId = null;
  return {
    objective,
    plan,
    version: memory.activePlan?.version ?? 0,
  };
}
module.exports = { validate, context };
