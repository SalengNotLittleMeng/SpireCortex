const path = require("node:path");
const directory = path.resolve(__dirname, "../../data/silent-pilot");
const version = "Silent A10 · 20261226 实验版";
const rooms = {
  normal: "Monster",
  group: "Monster",
  elite: "Elite",
  boss: "Boss",
};
let session;
function supports(s) {
  return (
    process.env.SPIRE_PILOT !== "0" &&
    s.character === "SILENT" &&
    Number.isInteger(s.ascension) &&
    s.ascension >= 0 &&
    s.ascension <= 10 &&
    s.playerCount === 1 &&
    String(s.gameVersion).replace(/^v/, "") === "0.113.1" &&
    [1, 2, 3].includes(s.act) &&
    Number.isInteger(s.floor) &&
    s.player.hp > 0 &&
    s.player.maxHp >= s.player.hp &&
    s.player.deck?.length > 0 &&
    s.player.deck.every((c) => c.id && Number.isInteger(c.upgradeLevel)) &&
    [s.player.relics, s.player.potions].every(
      (items) => Array.isArray(items) && items.every((x) => x?.id),
    )
  );
}
// 与离线 DictVectorizer 使用同一列序。词表以外的特征保持零。
function encode(s) {
  const { hp, maxHp, deck, relics, potions } = s.player;
  const row = {
    hp,
    maxHp,
    floor: s.floor,
    act: s.act,
    ascension: s.ascension,
    size: deck.length,
  };
  const add = (k) => (row[k] = (row[k] || 0) + 1);
  for (const c of deck) {
    add("card:" + c.id);
    add("cost:" + (c.cost ?? -1));
    if (c.upgradeLevel) add("upgrade:" + c.id + ":" + c.upgradeLevel);
    if (c.enchantmentId) add("enchant:" + c.id + ":" + c.enchantmentId);
  }
  for (const r of relics) add("relic:" + r.id);
  for (const p of potions) add("potion:" + p.id);
  return row;
}
async function infer(rows) {
  const ort = require("onnxruntime-node");
  const { names } = require(path.join(directory, "feature-schema.json"));
  session ??= ort.InferenceSession.create(
    path.join(directory, "damage-model.onnx"),
    { intraOpNumThreads: 1 },
  );
  const values = Float32Array.from(
    rows.flatMap((r) => names.map((n) => r[n] ?? 0)),
  );
  const result = await (
    await session
  ).run({
    features: new ort.Tensor("float32", values, [rows.length, names.length]),
  });
  return result[(await session).outputNames[0]].data;
}
async function predictBatch(states) {
  const { pool, residual } = require(path.join(directory, "reference.json"));
  const rows = [];
  const groups = states.map((s) => {
    const base = encode(s);
    return Object.entries(rooms).map(([kind, room]) => {
      // 未来敌人未知，按训练集同章遭遇频率加权，不读取地图隐藏信息。
      const entries = pool[s.act + ":" + kind].map(([enemies, count]) => {
        const row = { ...base, ["room:" + room]: 1 };
        for (const id of enemies)
          row["enemy:" + id] = (row["enemy:" + id] || 0) + 1;
        return { index: rows.push(row) - 1, count };
      });
      return { kind, entries };
    });
  });
  const values = await infer(rows);
  return groups.map((group, i) => {
    const damage = {},
      means = {};
    for (const { kind, entries } of group) {
      const mean =
        entries.reduce((a, e) => a + values[e.index] * e.count, 0) /
        entries.reduce((a, e) => a + e.count, 0);
      means[kind] = Number(mean.toFixed(2));
      // 近似分布用于路线采样。忽略净回血，不把它当成保证恢复。
      damage[kind] = {
        quantiles: residual[kind].map((v) => Math.max(0, mean + v)),
      };
    }
    // 仅在 A10 训练过。保留真实进阶输入，不人为缩放损血。
    const level = states[i].ascension;
    return {
      version:
        level === 10
          ? version
          : "A" + level + " · 沿用 " + version + "（跨难度未校准）",
      damage,
      means,
    };
  });
}
module.exports = { supports, predictBatch, encode, infer };
