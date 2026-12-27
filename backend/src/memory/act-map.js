// The topology belongs to one act. Never move the player along a recommendation.
module.exports = class ActMap {
  observe(state) {
    const { act, floor, currentCoord, actMap } = state;
    if (this.act !== act) {
      this.act = act;
      this.graph = null;
      this.last = null;
    }
    if (actMap?.nodes?.length) {
      this.graph = structuredClone(actMap);
      this.last = { floor, coord: actMap.currentCoord ?? currentCoord };
      return;
    }
    if (
      !this.graph ||
      ![
        "event",
        "rest",
        "shop",
        "card_selection",
        "rewards",
        "treasure",
        "map",
      ].includes(state.scene)
    )
      return;
    const coord =
      currentCoord ?? (floor === this.last?.floor ? this.last.coord : null);
    if (
      !coord ||
      !this.graph.nodes.some(
        (n) => n.coord.row === coord.row && n.coord.col === coord.col,
      )
    )
      return;
    this.last = { floor, coord };
    state.actMap = {
      ...structuredClone(this.graph),
      currentCoord: coord,
      cached: true,
    };
    for (const node of state.actMap.nodes)
      if (node.coord.row === coord.row && node.coord.col === coord.col)
        node.visited = true;
  }
};
