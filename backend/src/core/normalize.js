const fields = {
  play_card: "cardIndex",
  end_turn: "",
  select_map_node: "index",
  select_event_option: "optionIndex",
  rest_option: "option",
  shop_open: "",
  shop_buy: "itemIndex",
  shop_leave: "",
  select_card: "cardIndex",
  skip: "",
  select_reward: "rewardIndex",
  proceed: "",
  choose_hand_cards: "cardIndex",
  confirm_selection: "",
};
const agents = {
  combat: "Combat",
  hand_select: "Combat",
  map: "Map",
  event: "Event",
  shop: "Shop",
  rest: "Rest",
  card_selection: "Deck",
  rewards: "Reward",
  treasure: "Reward",
};
function normalize(raw) {
  const scene = raw.overlay?.type || raw.context,
    data = raw.overlay || raw[scene] || {},
    player = raw.player || {};
  const actions = [];
  for (const c of raw.available_commands || []) {
    if (!Object.hasOwn(fields, c.type)) continue;
    if (
      c.type === "rest_option" &&
      data.options?.some((o) => o.id === c.option && o.enabled === false)
    )
      continue;
    if (
      c.type === "select_event_option" &&
      data.options?.find((o, j) => (o.index ?? j) === c.optionIndex)?.locked
    )
      continue;
    const key = fields[c.type],
      i = c[key],
      cmd = { type: c.type };
    if (key) {
      if (key === "option" ? !i : !Number.isInteger(i)) continue;
      cmd[key] = i;
    }
    const item =
      (c.type === "shop_buy" &&
        data.items?.find((o, j) => (o.index ?? j) === i)) ||
      (c.type === "rest_option" && data.options?.find((o) => o.id === i)) ||
      (c.type === "select_card" &&
        data.cards?.find((card) => card.index === i)) ||
      (data.hand ||
        data.cards ||
        data.availableNodes ||
        data.options ||
        data.items ||
        data.rewards ||
        [])[i] ||
      {};
    if (
      c.type === "select_card" &&
      data.promptKey === "TO_REMOVE" &&
      !require("../agents/deck/removal-guard").selectable({ player }, item)
    )
      continue;
    const targets =
      c.type === "play_card" &&
      item.targetType === "AnyEnemy" &&
      c.targetIndex == null
        ? (data.enemies || []).map((e, j) => e.index ?? j)
        : [c.targetIndex];
    for (const t of targets) {
      const body = { ...cmd };
      if (c.type === "play_card" && Number.isInteger(t)) body.targetIndex = t;
      const label = [
        (c.type === "select_event_option" && (item.label || c.label)) ||
          (item.type === "card_removal" && "删牌服务") ||
          item.name ||
          c.name ||
          item.title ||
          item.description ||
          c.nodeType ||
          item.type ||
          i ||
          c.type,
        t != null ? "→ " + (data.enemies?.[t]?.name || t) : "",
      ]
        .join(" ")
        .trim();
      actions.push({ id: "a" + actions.length, label, cmd: body });
    }
  }
  return {
    seed: raw.seed,
    floorHistory: raw.floorHistory,
    room: raw.context,
    eventId: raw.eventId ?? raw.event?.id,
    playerCount: raw.playerCount,
    character: raw.character ?? player.character,
    ascension: raw.ascension,
    gameVersion: raw.gameVersion,
    combatPower: raw.combatPower,
    map: raw.map,
    currentCoord: raw.currentCoord ?? raw.map?.currentCoord,
    actMap: raw.actMap,
    act: raw.act,
    floor: raw.floor,
    scene,
    agent: agents[scene],
    player,
    data,
    actions,
  };
}
module.exports = normalize;
