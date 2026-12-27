# 升级知识库

cards.json 保存导入数据。upgrade-notes.json 只维护条件提示，无固定评分。运行项目根目录的 node scripts/build-upgrades.js 重建 upgrades.json，重新导入知识库也会自动生成。重启后端加载变更。

每条记录包含 before、after 的费用、关键词、描述，以及 changes 差异、summary 摘要、note 条件。source 指升级后描述的来源。imported 使用原升级描述，unchangedText 沿用原描述并单独修改费用或关键词，derived 表示依据数值补全文本。目前推导项是 BURST 和 PRECISE_CUT。知识库版本未与游戏逐张比对，静态结果不能覆盖实例变化。

战略工具 get_card_upgrade({cardId:"早有准备"}) 支持名称、英文或 ID。search_upgrades({field:"draw"}) 默认按当前牌组实例返回未升级且没有被游戏禁用的记录。scope 可用 CHARACTER_POOL 查询猎手或 ALL 查全库。field 按变化类型筛选，keyword 搜索牌名、描述和提示。offset 与 limit 支持分页。未收录不表示不可升级。
