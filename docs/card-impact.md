# 获得卡牌的公共评估

入口位于 backend/src/evaluation/cards/index.js。compare(state) 对合法的单选奖励、跳过、商店卡牌和提供 grantedCard 的确定事件做独立对照。商店 cost 是金币，energyCost 是打牌费用。没有明确奖励结构时不从事件文字猜测结果。

evaluate(state, {actionIds:["a0","a1"]}) 评估当前商店同时加入两张牌。非商店动作只接受一个，不合并互斥奖励。evaluate(state, {cardIds:["精准","刀刃之舞"]}) 评估静态基础牌的假设。战略层通过 evaluateCards 工具调用，最多五张。仅改变假设牌组，价格、槽位、路线风险和执行合法性由调用方另行处理。

base 和 after 是卡组指标；delta 只记录变化字段。damage、block、draw 是规则能识别的整副牌直接效果之和。起手按均匀抽取最多五张牌计算，不考虑额外过牌、固有和手牌上限。没有解析出的效果不能视为没有价值。reviewDirection 代表需要复核长期机制，不自动转型。条件清单维护在 backend/src/evaluation/parameters/card-conditions.json，来源仅表示潜在触发机会，药水单列。

规则模式仅对有跳过选项的奖励做基础偏好调整。模型模式把条件、牌面和差异附加到已有战略和商店请求，不为每张牌发起额外模型请求。假设牌组不写入实战记忆。
