# 战力模型与路线试算

入口是 backend/src/agents/deck/deck.agent.js 的 powerProfile(state)。接受 {source, overall, dimensions, confidence, uncertainty:{std}}。倍率均相对当前章节当前地图行，1 为同层参考，未传维度继承 overall，传入维度覆盖对应倍率。confidence 用于向 1 收缩，std 是相对战力绝对标准差。当前默认无卡牌质量模型，返回中性先验。

配置在 backend/src/evaluation/parameters/。cohorts 每条记录使用 gameVersion、character、ascension、act、floor、mean、sampleSize、source，floor 使用地图行，从 0 开始。缺少任一分组字段或无精确匹配时使用启发式曲线。社区房间参数和战力曲线分别维护，详见参数目录 README。需确保未来数据与初始战力和成长增量同尺度。

MapAgent 只在事件和地图联合规划时模拟，沿用实际血量、金币、药水数。默认每条 500 次，最多 500 条，超限标记 limited。未知房间仅抽样是否战斗；社区模式使用分章伤害、金币与购物统计，不另算药水减伤。候选以均衡、稳健、成长顺序去重。死亡率和分数不可当作实测胜率。开局奖励对路线的影响仍来自联合评分，未分别模拟每种奖励。

POST /api/preview 使用当前快照 id 和 profile，返回独立模拟结果，不写库、不执行、不调用模型。工作台试算不更改实时建议。修改算法参数时同步提升 config.version，并保留历史配置便于复现。

