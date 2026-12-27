// Only draws from the pile count. Generated cards, tutors and redraws are
// not extra random samples. Apply the hand limit after all modifiers stack.
const opening = {
  RING_OF_THE_SNAKE: 2,
  BAG_OF_PREPARATION: 2,
  BIG_MUSHROOM: -2,
};
const recurring = { PAELS_BLOOD: 1, FIDDLE: 2, SNECKO_EYE: 2 };
const during = {
  CENTENNIAL_PUZZLE: "首次损血+3",
  GAME_PIECE: "打出能力+1",
  GREMLIN_HORN: "敌人死亡+1",
  IRON_CLUB: "每打4张+1",
  JOSS_PAPER: "每消耗5张+1",
  UNCEASING_TOP: "空手+1",
  INK_BOTTLE: "按打牌计数触发",
};
function draws(
  player,
  { turn = 1, elite = false, previousPlayed, held = 0 } = {},
) {
  const relics = player.relics || [];
  let count = 5;
  for (const r of relics) {
    const id = r?.id ?? r;
    count += recurring[id] ?? 0;
    if (turn === 1) {
      count += opening[id] ?? 0;
      if (elite && id === "BOOMING_CONCH") count += 2;
      if (id === "RED_VINE_TEA" && r.counter !== 0) {
        const amount =
          r.cards ??
          r.description
            ?.replace(/\[[^\]]+\]/g, "")
            .match(/额外抽\s*(\d+)/)?.[1];
        if (amount != null) count += Number(amount);
      }
    }
    if (id === "RING_OF_THE_DRAKE" && turn <= 3) count += 2;
    if (
      id === "POCKETWATCH" &&
      turn > 1 &&
      previousPlayed >= 0 &&
      previousPlayed <= 3
    )
      count += 3;
    if (id === "PENDULUM" || id === "POLLINOUS_CORE") {
      const period = id === "PENDULUM" ? 3 : 4;
      const elapsed = Number.isInteger(r.counter) ? r.counter : 0;
      if ((elapsed + turn) % period === 0) count += period === 3 ? 1 : 2;
    }
  }
  return Math.max(0, Math.min(10 - held, count));
}
function profile(player) {
  const ids = (player.relics || []).map((r) => r?.id ?? r);
  const blocked = ids.includes("FIDDLE");
  const triggers = ids.filter((id) => during[id]).map((id) => during[id]);
  return {
    opening: draws(player),
    eliteOpening: draws(player, { elite: true }),
    turns: [1, 2, 3, 4].map((turn) => draws(player, { turn })),
    ...(ids.includes("POCKETWATCH")
      ? { pocketwatch: "上一回合至多出3张则次回合额外抽3，未计入固定值" }
      : {}),
    ...(blocked
      ? { blocksMidTurnDraw: true }
      : triggers.length
        ? { conditional: triggers }
        : {}),
    ...(ids.includes("SNECKO_EYE") ? { randomCosts: true } : {}),
    ...(ids.includes("GAMBLING_CHIP") ? { redraw: true } : {}),
  };
}
function regularDraw(player) {
  return Math.min(
    10,
    5 +
      (player.relics || []).reduce(
        (n, r) => n + (recurring[r?.id ?? r] ?? 0),
        0,
      ),
  );
}
module.exports = { draws, profile, regularDraw };
