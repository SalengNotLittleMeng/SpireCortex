const { z } = require("zod");
const upgrades = require("./upgrades");
const cards = require("../../data/knowledge/cards.json");
const relics = require("../../data/knowledge/relics.json");
const potions = require("../../data/knowledge/potions.json");
const terms = require("../../data/knowledge/terms.json");
const manifest = require("../../data/knowledge/manifest.json");
const key = (s) =>
  String(s ?? "")
    .trim()
    .toLowerCase();
const itemKey = (x) => (x.kind || (x.type ? "card" : "relic")) + ":" + x.id;
const entries = [...cards, ...relics, ...potions, ...terms];
const byId = new Map(entries.map((x) => [itemKey(x), x]));
const refName = (id) => byId.get(id)?.name || id;
const match = (rows, q) =>
  rows.filter((x) =>
    [
      x.id,
      x.en,
      x.name,
      ...(require("./ancient").aliases[x.id] || []),
      itemKey(x),
    ].some((s) => s && key(s) === key(q).replace(/^(card|relic|potion)\./, "")),
  );
const id = z.string().trim().min(1).max(120);
const page = {
  offset: z.number().int().nonnegative().default(0),
  limit: z.number().int().min(1).max(20).default(6),
};
const search = {
  ...page,
  keyword: z.string().max(100).default(""),
  pool: z.string().max(32).optional(),
};
const ench = require("./enchantments");
const schemas = {
  get_enchantment: { enchantmentId: id },
  search_enchantments: { ...page, keyword: z.string().max(100).default("") },
  get_event: { eventId: id, page: id.optional() },
  search_events: {
    relicOptions: z.boolean().optional(),
    ...page,
    keyword: z.string().max(100).default(""),
  },
  get_card_upgrade: { cardId: id },
  search_upgrades: {
    ...search,
    scope: z
      .enum(["CURRENT_DECK", "CHARACTER_POOL", "ALL"])
      .default("CURRENT_DECK"),
    field: id.optional(),
  },
  get_card: { cardId: id, upgraded: z.boolean().optional() },
  get_cards: { ids: z.array(id).min(1).max(12) },
  get_potion: { potionId: id },
  get_potions: { ids: z.array(id).min(1).max(12) },
  search_potions: {
    ...search,
    scope: z.enum(["CURRENT_RUN", "ALL"]).default("ALL"),
  },
  get_player_potions: page,
  get_relic: { relicId: id },
  get_relics: { ids: z.array(id).min(1).max(12) },
  get_keyword: { keyword: id },
  get_references: { entityId: id, ...page },
  search_cards: {
    ...search,
    scope: z.enum(["CURRENT_DECK", "CHARACTER_POOL", "ALL"]).default("ALL"),
    maxCost: z.number().nonnegative().optional(),
    character: z.literal("SILENT").optional(),
  },
  search_relics: {
    ...search,
    scope: z.enum(["CURRENT_RUN", "ALL"]).default("ALL"),
  },
  get_deck_details: page,
  get_player_relics: page,
};
function paginate(rows, { offset, limit }) {
  const items = rows.slice(offset, offset + limit);
  return {
    total: rows.length,
    items,
    nextOffset:
      offset + items.length < rows.length ? offset + items.length : null,
  };
}
// Never replace current costs, duplicate copies or live text with static estimates.
function inventory(state, isCard, isPotion = false) {
  const source = isCard
    ? state.player?.deck
    : isPotion
      ? state.player?.potions
      : state.player?.relics;
  if (!Array.isArray(source)) return null;
  return source
    .map((value, index) => {
      if (value == null) return null;
      const live = typeof value === "string" ? { name: value } : value || {};
      const name = live.name?.replace(/\+\d*$/, "");
      const candidates = match(
        isCard ? cards : isPotion ? potions : relics,
        live.id || name,
      );
      const row = candidates.length === 1 ? candidates[0] : null;
      const sameCharacter = /silent|猎手/i.test(state.character || "");
      const base =
        isCard && row?.pool === "silent" && !sameCharacter && !live.id
          ? null
          : row;
      const level =
        live.upgradeLevel ?? (/\+\d*$/.test(live.name || "") ? 1 : 0);
      const upgraded =
        isCard && level === 1 ? upgrades.get(base?.id)?.after : null;
      return {
        ...(isCard
          ? {
              instanceId: live.instanceId,
              ...(live.enchantmentId
                ? {
                    enchantmentId: live.enchantmentId,
                    enchantment: structuredClone(ench.find(live.enchantmentId)),
                  }
                : {}),
              upgradeLevel: level,
              canUpgrade: live.canUpgrade,
            }
          : {}),
        index,
        slot: isPotion ? (live.slot ?? index) : undefined,
        counter: live.counter,
        note: base?.note,
        en: base?.en,
        rarity: base?.rarity,
        unresolved: !live.description && base?.unresolved,
        id: base?.id || live.id,
        name: live.name || base?.name,
        cost: live.cost ?? upgraded?.cost ?? base?.cost,
        description:
          live.description || upgraded?.description || base?.description,
        source: live.description ? "game" : base ? "reference" : "unknown",
        pool: base?.pool,
        keywords: live.keywords ?? upgraded?.keywords ?? base?.keywords,
        references: base?.references,
      };
    })
    .filter(Boolean);
}
function query(tool, a, state) {
  if (tool === "get_card_upgrade") {
    const hits = match(cards, a.cardId);
    if (hits.length !== 1) return { candidates: hits.map((x) => x.id) };
    const row = upgrades.get(hits[0].id);
    return row
      ? { items: [structuredClone(row)] }
      : { items: [], unavailable: "未收录该牌的升级差异" };
  }
  if (tool === "search_upgrades") {
    const current = a.scope === "CURRENT_DECK";
    const pool = current ? inventory(state, true) : cards;
    if (!pool) return { unavailable: "当前快照未提供牌组" };
    const rows = [];
    for (const c of pool) {
      if (current && (c.upgradeLevel > 0 || c.canUpgrade === false)) continue;
      if (
        (a.scope === "CHARACTER_POOL" && c.pool !== "silent") ||
        (a.pool && c.pool !== key(a.pool))
      )
        continue;
      const row = upgrades.get(c.id);
      if (!row || (a.field && !row.changes.some((d) => d.field === a.field)))
        continue;
      if (
        a.keyword &&
        ![
          row.id,
          row.name,
          c.en,
          row.summary,
          row.after.description,
          row.note,
        ].some((s) => key(s).includes(key(a.keyword)))
      )
        continue;
      rows.push({
        id: row.id,
        name: row.name,
        instanceId: c.instanceId,
        index: c.index,
        summary: row.summary,
        note: row.note,
      });
    }
    return paginate(rows, a);
  }
  if (tool === "get_keyword") {
    const row = ench.find(a.keyword);
    return {
      items: [
        ...match(terms, a.keyword),
        ...(row ? [structuredClone(row)] : []),
      ],
    };
  }
  if (tool === "get_references") {
    const found = match(entries, a.entityId);
    if (found.length !== 1) return { candidates: found.map(itemKey) };
    const x = found[0];
    return {
      entity: itemKey(x),
      mentions: (x.references || []).map((k) => ({ id: k, name: refName(k) })),
      mentionedBy: paginate(
        entries
          .filter((y) => y.references?.includes(itemKey(x)))
          .map((y) => ({ id: itemKey(y), name: y.name })),
        a,
      ),
    };
  }
  const isCard = tool.includes("card") || tool === "get_deck_details";
  const isPotion = tool.includes("potion");
  const rows = isCard ? cards : isPotion ? potions : relics;
  if (
    tool.startsWith("get_") &&
    !["get_deck_details", "get_player_relics", "get_player_potions"].includes(
      tool,
    )
  ) {
    const ids = a.ids || [a.cardId || a.relicId || a.potionId];
    return {
      items: ids.map((q) => {
        const hits = match(rows, q);
        if (hits.length !== 1)
          return { query: q, candidates: hits.map((x) => x.id) };
        const x = hits[0];
        return a.upgraded
          ? {
              ...x,
              requestedUpgrade: {
                description: upgrades.get(x.id)?.after.description ?? null,
                keywords: upgrades.get(x.id)?.after.keywords,
                summary: upgrades.get(x.id)?.summary,
                available: upgrades.has(x.id),
                cost: x.upgrade?.cost ?? x.cost,
                changes: x.upgrade,
              },
            }
          : x;
      }),
    };
  }
  const current = tool.startsWith("get_") || a.scope?.startsWith("CURRENT");
  const pool = current ? inventory(state, isCard, isPotion) : rows;
  if (!pool) return { unavailable: "当前快照未提供对应数据" };
  const keyword = key(a.keyword);
  const filtered = pool.filter((x) => {
    if ((a.character || a.scope === "CHARACTER_POOL") && x.pool !== "silent")
      return false;
    if (a.pool && key(a.pool) !== x.pool) return false;
    if (a.maxCost != null && (!Number.isFinite(x.cost) || x.cost > a.maxCost))
      return false;
    return (
      !keyword ||
      [
        x.id,
        x.name,
        ...(require("./ancient").aliases[x.id] || []),
        x.en,
        x.description,
        x.upgradedDescription,
        x.note,
        ...(x.keywords || []),
        ...(x.references || []).map(refName),
      ].some((v) => key(v).includes(keyword))
    );
  });
  const result = paginate(filtered, a);
  if (current && isPotion) {
    const capacity = state.player?.potionCapacity;
    result.slots = {
      occupied: pool.length,
      capacity: capacity ?? null,
      free:
        Number.isInteger(capacity) && capacity >= pool.length
          ? capacity - pool.length
          : null,
    };
  }
  return result;
}
function toolsFor(state) {
  return Object.fromEntries(
    Object.entries(schemas).map(([name, fields]) => [
      name,
      (args) => {
        const result = z.strictObject(fields).safeParse(args);
        if (!result.success)
          return { error: "参数无效", fields: Object.keys(fields) };
        if (name === "get_enchantment" || name === "search_enchantments") {
          const { version, items } = ench.library;
          const q = key(result.data.keyword);
          const rows =
            name === "get_enchantment"
              ? [ench.find(result.data.enchantmentId)].filter(Boolean)
              : items.filter((x) =>
                  [x.id, x.name, x.en, x.description, x.note].some((v) =>
                    key(v).includes(q),
                  ),
                );
          return {
            source: "本机游戏文本与附魔说明",
            version,
            versionVerified: state.gameVersion === version,
            ...paginate(structuredClone(rows), {
              offset: 0,
              limit: 1,
              ...result.data,
            }),
          };
        }
        if (name === "get_event" || name === "search_events")
          return require("./events").query(name, result.data, state);
        return {
          source:
            name.includes("potion") || name.includes("relic")
              ? "Spire Codex + local"
              : "Spire Codex",
          versionVerified: false,
          ...query(name, result.data, state),
        };
      },
    ]),
  );
}
module.exports = { toolsFor, manifest };
