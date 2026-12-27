// Compare multisets: the bridge reindexes every remaining item after a sale.
const identity = (item) =>
  JSON.stringify([item.type, item.id || item.name, item.upgradeLevel || 0]);
function difference(left, right) {
  const counts = new Map();
  for (const item of right)
    counts.set(identity(item), (counts.get(identity(item)) || 0) + 1);
  return left.filter((item) => {
    const id = identity(item);
    if (!counts.get(id)) return true;
    counts.set(id, counts.get(id) - 1);
    return false;
  });
}
function possessions(player) {
  return [
    ["deck", "card"],
    ["relics", "relic"],
    ["potions", "potion"],
  ].flatMap(([key, type]) =>
    (player?.[key] || []).filter(Boolean).map((item) => ({ ...item, type })),
  );
}
function listing(raw) {
  if (
    raw.shop?.isOpen === false ||
    !Array.isArray(raw.shop?.items) ||
    raw.overlay
  )
    return null;
  return raw.shop.items;
}
function sameRoom(previous, raw) {
  return ["act", "floor"].every(
    (key) =>
      previous?.[key] == null || raw[key] == null || previous[key] === raw[key],
  );
}
class ShopPause {
  reset() {
    this.last = null;
    this.expected = [];
    this.reason = null;
  }
  constructor() {
    this.reset();
  }
  remember(snapshot) {
    const { raw, decision, state } = snapshot;
    if (raw.context !== "shop" || state.scene !== "shop" || !listing(raw))
      return;
    const order = decision?.planning?.reports?.Shop?.data?.selected?.ids || [
      decision?.pick?.id,
    ];
    this.expected = order
      .map((id) => {
        const cmd = state.actions.find((a) => a.id === id)?.cmd;
        if (cmd?.type === "shop_buy")
          return raw.shop.items.find(
            (item, i) => (item.index ?? i) === cmd.itemIndex,
          );
      })
      .filter(Boolean);
  }
  observe(raw) {
    if (!sameRoom(this.last, raw)) this.reset();
    if (raw.context !== "shop") {
      // Unknown transitions and shop overlays are not proof the player has left.
      if (
        raw.shopPreview ||
        !raw.context ||
        raw.context === "unknown" ||
        raw.context === "card_selection"
      )
        return;
      this.reset();
      return;
    }
    if (this.reason) return;
    // A removal selection is a purchase intent even when gold is charged on confirmation.
    if (
      this.last &&
      raw.overlay?.promptKey === "TO_REMOVE" &&
      this.expected[0]?.type !== "card_removal"
    ) {
      this.reason = "玩家自行选择了删牌服务";
      return;
    }
    const now = listing(raw);
    if (!now) return;
    const prev = this.last;
    this.last = raw;
    if (!prev) return;
    const spent =
      (prev.player?.gold ?? prev.shop.gold) -
      (raw.player?.gold ?? raw.shop.gold);
    const removed = difference(prev.shop.items, now);
    const gained = difference(
      possessions(raw.player),
      possessions(prev.player),
    );
    // A price refresh, hover, inventory reorder or discarded potion alone is not a purchase.
    if (!(spent > 0) && !removed.length && !gained.length) return;
    const evidence = removed.length ? removed : gained;
    const count = Math.max(1, evidence.length);
    const expected = this.expected.slice(0, count);
    const cost = expected.reduce((n, c) => n + (c.cost ?? c.price), 0);
    const matches =
      expected.length === count &&
      (evidence.length
        ? difference(evidence, expected).length === 0
        : spent === cost &&
          prev.shop.items.filter((c) => (c.cost ?? c.price) === cost).length ===
            1);
    if (matches) {
      this.expected.splice(0, count);
      return;
    }
    this.reason = this.expected.length
      ? "实际购物与当前建议不一致"
      : "未收到新建议前，商店购买状态已变化";
  }
}
module.exports = ShopPause;
