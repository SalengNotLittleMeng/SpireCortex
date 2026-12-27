const { unknownPool, roomType, eventGrowth } = require("./unknown-model");
const config = require("../parameters");
const { getBaseline } = require("./baseline-model");
const { evaluate } = require("./power-estimator");
const growth = require("./growth-model");
const encounter = require("./encounter-model");

// 同一次规划的所有路径共享按「楼层 × 样本号 × 效果」索引的随机数。
// 即使某条路线提前死亡，也不会改变后续样本，便于比较参数调整前后的结果。
function randomTable(size, seed) {
  let x = seed;
  return Float64Array.from({ length: size }, () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  });
}
function prepare(state, input, options = {}) {
  const graph = state.actMap;
  const query = {
    act: state.act || graph.act || 1,
    floor: graph.currentCoord?.row ?? 0,
    character: state.character,
    ascension: state.ascension,
    gameVersion: state.gameVersion,
  };
  const profile = evaluate(query, input);
  const samples = options.samples ?? config.samples;
  const seed = options.seed ?? config.seed;
  if (
    !Number.isInteger(samples) ||
    samples < 1 ||
    samples > 2000 ||
    !Number.isInteger(seed)
  )
    throw Error("采样配置错误");
  const rows = Math.max(...graph.nodes.map((n) => n.coord.row));
  if (!Number.isInteger(rows) || rows < 0 || rows > 100)
    throw Error("地图行数异常");
  const baselines = Array.from(
    { length: rows + 1 },
    (_, floor) => getBaseline({ ...query, floor }).mean,
  );
  const params = config.forAct(query.act, query.gameVersion);
  // 只接收已校准的损血分位表，均值不能直接当作损血分布。
  const damage = options.forecast?.damage ?? params.damage;
  return {
    samples,
    seed,
    profile,
    params: { ...params, damage },
    baselines,
    random: randomTable((rows + 2) * samples * 8, seed),
    pool: unknownPool(query.act, query.gameVersion),
    juzu: state.player.relics?.some((r) =>
      [r?.id, r?.name, r].some((x) =>
        ["JUZU_BRACELET", "RELIC.JUZU_BRACELET", "佛珠手链"].includes(x),
      ),
    ),
    player: state.player,
  };
}
function classify(type) {
  const name = type.toLowerCase().replaceAll("_", "");
  return (
    {
      monster: "normal",
      elite: "elite",
      boss: "boss",
      restsite: "rest",
      rest: "rest",
      merchant: "shop",
      shop: "shop",
      treasure: "treasure",
      unknown: "unknown",
    }[name] || "other"
  );
}
/** 每次调用从真实玩家状态开始，绝不继承上轮推演的虚拟奖励。 */
function simulate(nodes, env) {
  const { samples, player, profile, baselines, random, params } = env;
  const steps = nodes.map((n) => ({
    type: classify(n.type),
    floor: n.coord.row,
  }));
  const minimums = [];
  let nearDeaths = 0,
    deaths = 0,
    hpSum = 0,
    powerSum = 0,
    goldSum = 0;
  for (let i = 0; i < samples; i++) {
    let hp = player.hp,
      maxHp = player.maxHp,
      min = hp,
      gold = player.gold ?? 0,
      potions = player.potions?.filter(Boolean).length || 0,
      gain = 0;
    // 初始误差只抽一次，整条轨迹共用。均匀分布半宽为标准差乘根号三。
    const error =
      (random[i * 8] * 2 - 1) *
      Math.sqrt(3) *
      profile.std *
      profile.baseline.mean;
    let distance = 0;
    for (const step of steps) {
      distance++;
      const offset = ((step.floor + 1) * samples + i) * 8;
      let kind = step.type;
      if (kind === "unknown")
        kind = roomType(
          env.pool,
          random[offset],
          params.unknownCombat,
          env.juzu,
        );
      if (kind === "normal" && random[offset + 1] < params.groupChance)
        kind = "group";
      if (kind === "event") {
        const choices = env.pool.choices;
        const e = choices[Math.floor(random[offset + 6] * choices.length)];
        // 无法支付的选择按放弃处理，避免低血量样本盲目献祭。
        if (
          gold + (e.gold || 0) < 0 ||
          (!e.combat && hp + Math.round(e.hp || 0) <= 0)
        )
          continue;
        maxHp = Math.max(1, maxHp + Math.round(e.max || 0));
        hp = Math.max(0, Math.min(maxHp, hp + Math.round(e.hp || 0)));
        min = Math.min(min, hp);
        if (!hp) {
          if (distance <= config.nearSteps) nearDeaths++;
          break;
        }
        gold += Math.round(e.gold || 0);
        potions = Math.max(0, potions + Math.round(e.potion || 0));
        gain += eventGrowth(e);
      } else if (kind === "rest") {
        if (hp / maxHp < config.restThreshold)
          hp = Math.min(maxHp, hp + Math.floor(maxHp * config.healFraction));
        else gain += growth.sample("upgrade", random[offset + 2]);
      } else if (kind === "shop" && gold >= params.shopSpend) {
        gold -= params.shopSpend;
        gain += growth.sample("purchase", random[offset + 2]);
      } else if (kind === "treasure")
        gain += growth.sample("relic", random[offset + 2]);
      else if (config.encounters[kind]) {
        let loss = encounter.sample(
          kind,
          profile.effective[kind] + gain + error,
          baselines[step.floor],
          random[offset + 3],
          params.damage,
        );
        if (!params.damage && loss >= config.potionBlock && potions > 0) {
          potions--;
          loss -= config.potionBlock;
        }
        hp = Math.max(0, hp - loss);
        min = Math.min(min, hp);
        // 死亡为吸收态，无法在后续营火复活，也不领取本场战斗奖励。
        if (!hp) {
          if (distance <= config.nearSteps) nearDeaths++;
          break;
        }
        if (kind !== "boss") {
          gain += growth.sample("card", random[offset + 4]);
          gold += kind === "elite" ? params.gold.elite : params.gold.normal;
          if (kind === "elite")
            gain += growth.sample("relic", random[offset + 5]);
        }
      }
    }
    minimums.push(min);
    if (!hp) deaths++;
    else {
      hpSum += hp;
      powerSum += gain;
      goldSum += gold;
    }
  }
  minimums.sort((a, b) => a - b);
  const survivors = samples - deaths;
  const mean = (value) =>
    survivors ? Number((value / survivors).toFixed(3)) : null;
  // 低分位含死亡样本；终局资源均值仅统计幸存轨迹，避免混淆口径。
  const risk = deaths / samples,
    p10 = minimums[Math.floor((samples - 1) * 0.1)];
  const gain = mean(powerSum);
  const survival =
    config.scoreWeights.survival * (1 - risk) +
    (config.scoreWeights.lowHp * p10) / player.maxHp;
  const score =
    survival + config.scoreWeights.growth * (gain ?? 0) * (1 - risk);
  return {
    risk,
    nearSteps: Math.min(config.nearSteps, steps.length),
    nearRisk: nearDeaths / samples,
    p10,
    finalHp: mean(hpSum),
    gold: mean(goldSum),
    gain,
    survival,
    score: Number(score.toFixed(2)),
  };
}
module.exports = { prepare, simulate };
