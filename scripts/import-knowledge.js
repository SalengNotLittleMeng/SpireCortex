// 离线导入。源文件放在命令行指定目录，运行时不访问网络。
const fs = require("node:fs");
const path = require("node:path");
const folder = process.argv[2];
const dest = path.resolve(__dirname, "../backend/data/knowledge");
const load = (name) =>
  JSON.parse(fs.readFileSync(path.join(folder, name + ".json"), "utf8"));
const clean = (s) =>
  s?.replace(
    /\[\/?(gold|blue|red|green|purple|orange|pink|yellow|b|i)\]/gi,
    "",
  ) ?? null;
const notes = require("../backend/data/knowledge/item-notes.json");
const terms = ["keywords", "glossary", "powers"].flatMap((kind) =>
  load(kind).map((x) => ({
    id: x.id,
    kind,
    name: x.name,
    description: clean(x.description),
  })),
);
function records(kind) {
  const english = new Map(load(kind + "en").map((x) => [x.id, x.name]));
  return load(kind)
    .filter((x) =>
      kind === "cards"
        ? [
            "silent",
            "token",
            "colorless",
            "event",
            "status",
            "curse",
            "quest",
          ].includes(x.color)
        : true,
    )
    .map((x) => {
      const row = {
        id: x.id,
        name: x.name,
        en: english.get(x.id),
        pool: x.color || x.pool,
        rarity: x.rarity,
        description: clean(x.description),
      };
      if (kind !== "cards") {
        const type = kind === "potions" ? "potion" : "relic";
        Object.assign(row, {
          kind: type,
          note: notes[type][x.id],
          referencePrice: x.merchant_price ?? undefined,
        });
        if (!row.description || !row.en)
          throw Error("Missing item data " + x.id);
      }
      if (kind === "cards")
        Object.assign(row, {
          type: x.type,
          cost: x.is_x_cost ? "X" : x.cost,
          keywords: x.keywords || [],
          upgrade: x.upgrade,
          upgradedDescription: clean(x.upgrade_description),
          target: x.target,
          multiplayerOnly: !!x.multiplayer_only,
        });
      // 仅记录实体提及。来源中的 spawns_cards 也包括仅增强小刀的牌。
      const mentions = new Set(
        (x.spawns_cards || []).map((id) => "card:" + id),
      );
      for (const k of x.keywords_key || [])
        mentions.add(
          "keywords:" + k.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase(),
        );
      for (const [, name] of [x.description, x.upgrade_description]
        .join(" ")
        .matchAll(/\[gold\](.*?)\[\/gold\]/g)) {
        for (const t of terms)
          if (t.name === name) mentions.add(t.kind + ":" + t.id);
        if (name === "小刀") mentions.add("card:SHIV");
      }
      return { ...row, references: [...mentions] };
    });
}
const cards = records("cards"),
  relics = records("relics"),
  potions = records("potions");
// Keep local version-specific entries only when absent from the public snapshot.
const supplements = require("../backend/data/knowledge/local-items.json");
for (const item of supplements) {
  const rows = item.kind === "potion" ? potions : relics;
  if (!rows.some((c) => c.id === item.id)) rows.push(item);
}
for (const [kind, list] of Object.entries({ relic: relics, potion: potions })) {
  for (const key of Object.keys(notes[kind]))
    if (!list.some((x) => x.id === key))
      throw Error("Unknown item note " + key);
}
for (const rows of [cards, relics, potions, terms]) {
  if (
    !rows.length ||
    rows.some((x) => !x.name || !x.id) ||
    new Set(rows.map((x) => (x.kind || "") + ":" + x.id)).size !== rows.length
  )
    throw Error("条目缺失或重复");
}
if (
  !cards.some((x) => x.id === "SHIV") ||
  !relics.some((x) => x.pool === "silent")
)
  throw Error("缺少猎手数据");
const upgradeCount = require("./build-upgrades").generate(cards);
const manifest = {
  source: "https://spire-codex.com/api/",
  language: "zhs",
  localItems: supplements.length,
  gameVersion: null,
  imported: new Date().toISOString(),
  counts: {
    cards: cards.length,
    upgrades: upgradeCount,
    silent: cards.filter((x) => x.pool === "silent").length,
    relics: relics.length,
    potions: potions.length,
    terms: terms.length,
  },
};
for (const [name, data] of Object.entries({
  cards,
  relics,
  potions,
  terms,
  manifest,
}))
  fs.writeFileSync(
    path.join(dest, name + ".json"),
    JSON.stringify(data, null, 2) + "\n",
  );
console.log(manifest);
