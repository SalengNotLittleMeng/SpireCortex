module.exports = class ResourceAgent {
  analyze({ state: { player }, strategy }) {
    return {
      hp: player.hp,
      maxHp: player.maxHp,
      gold: player.gold,
      potions: player.potions?.length,
      safe: strategy.safe,
      reserve: strategy.reserve,
    };
  }
};
