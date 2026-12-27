const { prepare, simulate } = require("../../evaluation/power/route-simulator");
const config = require("../../evaluation/parameters");
const key = (c) => c && c.row + ":" + c.col;
const shop = (n) => /shop|merchant|商店/i.test(n.type);
const elite = (n) => /elite|精英/i.test(n.type);
const rest = (n) => /rest|休息/i.test(n.type);

// 有真实血量时逐条模拟。旧快照缺少资源时保留原有拓扑筛选。
module.exports = function analyzeGraph(
  state,
  input = state.combatPower,
  options = {},
) {
  const graph = state.actMap;
  if (!graph?.nodes?.length) return null;
  const nodes = new Map(graph.nodes.map((n) => [key(n.coord), n]));
  const current = nodes.get(key(graph.currentCoord));
  const starts =
    state.agent === "Map"
      ? state.map?.availableNodes?.map((n) => n.coord)
      : current?.children?.length
        ? current.children
        : !current || current.coord.row === 0
          ? graph.startCoords
          : [];
  if (!starts?.length) return null;
  const boss = key(graph.secondBossCoord || graph.bossCoord);
  let count = 0,
    limited = false;
  const routes = [];
  const coveredActions = new Set();
  let incomplete = false;
  const env =
    state.player?.maxHp > 0 && state.player?.hp > 0
      ? prepare(
          state,
          options.forecast
            ? { overall: 1, confidence: 1, source: options.forecast.version }
            : input,
          options,
        )
      : null;
  // 限制异常地图的计算量，截断时显式标记。
  const limit = 500;

  for (const [startIndex, coord] of starts.entries()) {
    const action = state.actions.find((a) => a.cmd.index === startIndex);
    if (state.agent === "Map" && !action) continue;
    const best = new Map();
    let visits = 0;
    function visit(c, path) {
      if ((env && count >= limit) || ++visits > 25000) {
        limited = true;
        return;
      }
      const node = nodes.get(key(c));
      if (!node || path.includes(node)) {
        incomplete = true;
        return;
      }
      const next = [...path, node];
      if (key(c) !== boss) {
        if (!node.children?.length) incomplete = true;
        for (const child of node.children || []) visit(child, next);
        return;
      }
      count++;
      if (action) coveredActions.add(action.id);
      const firstShop = next.findIndex(shop),
        firstElite = next.findIndex(elite);
      const elites = next.filter(elite).length,
        rests = next.filter(rest).length;
      const summary = {
        actionId: state.agent === "Map" ? action?.id : undefined,
        coord,
        firstShop: firstShop < 0 ? null : firstShop + 1,
        firstElite: firstElite < 0 ? null : firstElite + 1,
        elites,
        rests,
        shop:
          firstShop >= 0 &&
          firstShop < 5 &&
          (firstElite < 0 || firstShop < firstElite),
        elite: firstElite >= 0 && firstElite < 7,
        path: next.map((n) => key(n.coord)),
        type:
          "第" +
          (coord.col + 1) +
          "列 · " +
          (firstShop < 0 ? "无商店" : "第" + (firstShop + 1) + "步商店") +
          " · " +
          elites +
          "精英 / " +
          rests +
          "休息",
      };
      if (env) {
        routes.push({ ...summary, projection: simulate(next, env) });
        return;
      }
      const metrics = {
        economy: summary.shop
          ? 100 - firstShop
          : firstShop < 0
            ? -100
            : -firstShop,
        attack: elites,
        rest: rests,
        safe: -elites,
      };
      for (const [name, value] of Object.entries(metrics)) {
        if (!best.has(name) || value > best.get(name).value)
          best.set(name, { value, summary });
      }
    }
    visit(coord, []);
    for (const route of new Set([...best.values()].map((b) => b.summary)))
      routes.push({ ...route, index: routes.length });
  }
  if (env && routes.length) {
    // 先选综合最优，再从不同路径中选低风险和高成长方案。
    const selected = [];
    for (const [category, metric] of [
      ["均衡", (p) => p.score],
      ["稳健", (p) => p.survival],
      ["成长", (p) => (p.gain || 0) * (1 - p.risk)],
    ]) {
      const pool = routes.filter(
        (r) => !selected.some((s) => s.path.join() === r.path.join()),
      );
      if (!pool.length) break;
      const best = pool.sort(
        (a, b) =>
          metric(b.projection) - metric(a.projection) ||
          b.projection.score - a.projection.score,
      )[0];
      selected.push({ ...best, index: selected.length, category });
    }
    // Reuse the original forecast and seed. Stop before a second campfire heals us.
    if (options.checkpoint && current) {
      for (const route of selected) {
        const path = route.path.map((id) => nodes.get(id));
        const stop = path.findIndex(
          (n) => rest(n) || /boss|首领/i.test(n.type),
        );
        const horizon =
          stop < 0 ? path : path.slice(0, stop + (rest(path[stop]) ? 0 : 1));
        const project = (player) => {
          const { risk, p10, finalHp } = simulate(horizon, { ...env, player });
          return { risk, p10, survivorHp: finalHp };
        };
        const hp = options.checkpoint.afterHp;
        route.checkpoint = {
          steps: horizon.length,
          until: stop >= 0 && rest(path[stop]) ? "下个火堆前" : "Boss 战后",
          base: project(env.player),
          healed: Number.isFinite(hp) ? project({ ...env.player, hp }) : null,
        };
      }
    }
    return {
      routes: selected,
      complete:
        !limited &&
        !incomplete &&
        state.agent === "Map" &&
        starts.length === state.actions.length &&
        coveredActions.size === starts.length,
      count,
      limited,
      nodeCount: nodes.size,
      simulation: {
        version: config.version,
        parameterSource: env.params.source,
        samples: env.samples,
        seed: env.seed,
        profile: env.profile,
        expectedLoss: options.forecast?.means,
        forecast: options.forecast?.version ?? null,
      },
    };
  }
  return routes.length
    ? { routes, count, limited, nodeCount: nodes.size }
    : null;
};
