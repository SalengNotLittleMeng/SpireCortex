const fs = require("node:fs");
const path = require("node:path");
const read = require("./read-game-text");
const game = process.argv[2] || "D:/steam/steamapps/common/Slay the Spire 2";
const dest = path.resolve(__dirname, "../backend/data/knowledge");
const { version, commit } = JSON.parse(
  fs.readFileSync(path.join(game, "release_info.json"), "utf8"),
);
const files = read(
  game,
  /^localization\/(zhs|eng)\/(events|ancients|relics)\.json$/,
);
const load = (name, lang = "zhs") =>
  JSON.parse(files["localization/" + lang + "/" + name + ".json"]);
const templates = {};
const events = [];
for (const table of ["events", "ancients"]) {
  const zh = load(table),
    en = load(table, "eng");
  for (const id of new Set(Object.keys(zh).map((k) => k.split(".")[0]))) {
    const texts = Object.fromEntries(
      Object.entries(zh).filter(([k]) => k.startsWith(id + ".")),
    );
    const options = [
      ...new Set(
        Object.keys(texts)
          .filter((k) => k.includes(".options."))
          .map((k) => k.replace(/\.(title|description)$/, "")),
      ),
    ];
    for (const key of options)
      templates[key] = {
        title: zh[key + ".title"] || "",
        description: zh[key + ".description"] || "",
        en: en[key + ".title"],
        enDescription: en[key + ".description"],
      };
    events.push({
      table,
      id,
      name: zh[id + ".title"] || id,
      en: en[id + ".title"],
      texts,
      options,
    });
  }
}
const relics = load("relics"),
  en = load("relics", "eng");
for (const [key, description] of Object.entries(relics)) {
  if (!key.endsWith(".eventDescription")) continue;
  const id = key.split(".")[0];
  templates[key] = {
    title: relics[id + ".title"],
    description,
    en: en[id + ".title"],
    enDescription: en[key],
    relicId: id,
  };
}
// Some Ancient options use the regular relic description directly.
for (const { id, rarity } of require("../backend/data/knowledge/relics.json")) {
  if (rarity !== "先古遗物" || templates[id + ".eventDescription"]) continue;
  const key = id + ".description";
  if (relics[key])
    templates[key] = {
      title: relics[id + ".title"],
      description: relics[key],
      en: en[id + ".title"],
      enDescription: en[key],
      relicId: id,
    };
}
const effects = require("../backend/data/knowledge/event-effects.json");
for (const [key, entry] of Object.entries(templates)) {
  const rule = effects[key];
  if (
    !rule ||
    entry.title !== rule.title ||
    entry.description !== rule.description
  )
    throw Error("Review changed event option: " + key);
}
fs.writeFileSync(
  path.join(dest, "events.json"),
  JSON.stringify({ version, commit, events, templates }, null, 2) + "\n",
);
console.log(version, events.length, Object.keys(templates).length);
