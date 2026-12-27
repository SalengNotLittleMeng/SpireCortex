/** 子类只处理场景评分。策略只返回候选 ID，不能构造游戏命令。 */
module.exports = class BaseAgent {
  /**
   * @param {{agent:string,actions:Array,player:object,data:object}} state 标准化局面
   * @param {{goal:string,safe:boolean,reserve:number,report?:object}} strategy 战略偏好
   * @param {{name:string,choose:Function}} policy 同步或异步策略
   * @returns {Promise<object>} 已从本地候选动作解析的决策
   */
  async decide(state, strategy, policy) {
    const start = Date.now();
    const ranked = state.actions
      .map((action) => ({
        ...action,
        score: this.score(action, state, strategy),
      }))
      .sort((a, b) => b.score - a.score);
    const result = await policy.choose(
      structuredClone({ state, strategy, legalActions: state.actions, ranked }),
    );
    const pick = ranked.find((a) => a.id === result?.id);
    if (!pick || typeof result.reason !== "string") throw Error("无效决策");
    return {
      pick,
      ranked,
      reason: result.reason,
      policy: policy.name,
      usage: result.usage,
      ms: Date.now() - start,
    };
  }
};
