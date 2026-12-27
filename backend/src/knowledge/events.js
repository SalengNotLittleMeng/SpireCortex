const library = require("../../data/knowledge/events.json");
const rules = require("../../data/knowledge/event-effects.json");
const clean = (s) =>
  String(s ?? "")
    .replace(/\[[^\]]+\]/g, "")
    .trim();
const norm = (s) => clean(s).replace(/\s/g, "").toLowerCase();
const relicKeys = Object.keys(library.templates).filter(
  (k) => library.templates[k].relicId,
);
const events = library.events.filter(
  (e) =>
    ![
      "ERROR",
      "PROCEED",
      "GENERIC",
      "SHARED_EVENT_INFO",
      "DEPRECATED_EVENT",
      "MOCK_EVENT_MODEL",
    ].includes(e.id),
);
function lookup(id) {
  if (!id) return;
  return events.find((e) =>
    [e.id, e.name, e.en].some((x) => norm(x) === norm(id)),
  );
}
const relicOptions = relicKeys.map((key) => {
  const t = library.templates[key];
  return {
    id: t.relicId,
    name: t.title,
    en: t.en,
    table: "relics",
    texts: { [key]: t.description },
    options: [key],
  };
});
function query(tool, args, state) {
  const common = {
    source: "本机游戏",
    version: library.version,
    versionVerified: state.gameVersion === library.version,
  };
  if (tool === "search_events") {
    const term = norm(args.keyword);
    const rows = (args.relicOptions ? relicOptions : events)
      .filter((e) => norm(JSON.stringify(e)).includes(term))
      .map((e) => ({
        id: e.id,
        name: e.name,
        en: e.en,
        type:
          e.table === "relics"
            ? "遗物选项"
            : e.table === "ancients"
              ? "先古之民"
              : "事件",
        description: clean(
          e.texts[e.id + ".pages.INITIAL.description"] ||
            e.texts[e.id + ".epithet"] ||
            (e.table === "relics" && rules[e.options[0]].description) ||
            e.name,
        ),
        options: e.options.map((k) => ({
          key: k,
          ...rules[k],
          ...require("./enchantments").hints([rules[k]?.description]),
        })),
        texts: e.texts,
      }));
    const end = args.offset + args.limit;
    return {
      ...common,
      items: rows.slice(args.offset, end),
      total: rows.length,
      nextOffset: end < rows.length ? end : null,
    };
  }
  const e =
    lookup(args.eventId) ??
    relicOptions.find((x) =>
      [x.id, x.name, x.en].some((v) => norm(v) === norm(args.eventId)),
    );
  if (!e) return { ...common, items: [], unavailable: "未匹配事件" };
  const options = e.options
    .filter((k) => !args.page || k.split(".")[2] === args.page)
    .map((k) => ({
      key: k,
      ...rules[k],
      ...require("./enchantments").hints([rules[k]?.description]),
    }));
  return {
    ...common,
    items: [
      {
        id: e.id,
        name: e.name,
        options,
        texts: Object.fromEntries(
          Object.entries(e.texts).filter(
            ([k]) =>
              !args.page || k.startsWith(e.id + ".pages." + args.page + "."),
          ),
        ),
      },
    ],
  };
}
// Match templates by literal segments. Never evaluate game formatting expressions.
function bind(template, value) {
  if (!template || !value) return;
  const text = clean(value).replace(/\s/g, "");
  const source = clean(template)
    .replace(/\s/g, "")
    .replace(/\{\w+:plural:([^{}|]+)\|\1\}/g, "$1");
  const vars = {};
  let i = 0,
    j = 0;
  for (const m of source.matchAll(/\{(\w+)(?::[^{}]*)?\}/g)) {
    const prefix = source.slice(i, m.index);
    if (!text.startsWith(prefix, j)) return;
    j += prefix.length;
    i = m.index + m[0].length;
    const suffix = source.slice(i).split("{")[0];
    if (!suffix && i !== source.length) return;
    const end = suffix ? text.indexOf(suffix, j) : text.length;
    if (end <= j) return;
    const raw = text.slice(j, end);
    if (!raw.includes("{")) vars[m[1]] = /^\d+$/.test(raw) ? Number(raw) : raw;
    j = end;
  }
  if (source.slice(i) !== text.slice(j)) return;
  return vars;
}
function bindings(key, option) {
  const t = library.templates[key];
  const title = option.label || option.title;
  const a = bind(t.title, title) || bind(t.en, title);
  const b =
    bind(t.description, option.description) ||
    bind(t.enDescription, option.description);
  return { title: a, description: b };
}
function match(e, data, opt) {
  const keys = e?.options || [];
  if (opt.descriptionKey && relicKeys.includes(opt.descriptionKey))
    return opt.descriptionKey;
  const raw = [opt.descriptionKey, opt.titleKey].filter(Boolean);
  for (const k of raw) {
    const key = k.replace(/\.(title|description)$/, "");
    if (keys.includes(key)) return key;
  }
  const page = data.pageKey?.includes(".pages.")
    ? data.pageKey.split(".")[2]
    : undefined;
  const pool = keys.filter(
    (k) => !page || [page, "ALL"].includes(k.split(".")[2]),
  );
  const hits = pool.filter((k) => bindings(k, opt).title);
  if (hits.length === 1) return hits[0];
  const byText = (hits.length ? hits : pool).filter(
    (k) => bindings(k, opt).description,
  );
  if (byText.length === 1) return byText[0];
  // “给他60金币” also matches “给他{Potion}”. Prefer an explicit numeric price.
  const priced = (byText.length ? byText : hits).filter((k) =>
    Number.isFinite(bindings(k, opt).title?.Gold),
  );
  if (priced.length === 1) return priced[0];
  if (
    e?.table === "ancients" ||
    raw.some((k) => k.endsWith(".eventDescription")) ||
    !e
  ) {
    const choices = relicKeys.filter(
      (k) =>
        raw.includes(k) ||
        raw.includes(library.templates[k].relicId + ".title") ||
        bindings(k, opt).title,
    );
    if (choices.length === 1) return choices[0];
  }
}
module.exports = { library, rules, lookup, query, bindings, match, clean };
