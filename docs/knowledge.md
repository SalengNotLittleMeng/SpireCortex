# 静默猎手静态知识库

工作台展开「游戏知识库」，可检索名称、ID 和中文效果，切换到当前卡组或遗物可查看模组上报的文本。查询仅在本地执行。规则模式也能使用，无需打开付费开关。

数据位于 backend/data/knowledge。cards.json 收录猎手、无色、衍生、事件、状态、诅咒和任务牌。relics.json 和 potions.json 收录各角色及共享物品。local-items.json 补充本机 v0.113.1 独有条目，动态变量标记 unresolved，item-notes.json 单独维护条件提示。referencePrice 仅供参考，实际以商店快照 cost 为准。terms.json 包含关键词、术语和能力状态。manifest.json 记录导入时间和数量。

数据来自 [Spire Codex](https://spire-codex.com/openapi.json) 的公开接口，无法确认快照与本机版本完全一致。仅用于本地参考，未核实再分发许可。游戏显示的实际费用与描述优先。未识别卡牌仍保留原文。references 是文本或源数据提及，不推断生成、条件满足、协同或强度。缺少升级描述时可查 upgrade 变化，不能假定升级无效。

## 离线刷新

在单独的源目录保存 /api/cards、/api/relics、/api/potions、/api/keywords、/api/glossary、/api/powers 六个接口带 ?lang=zhs 的 JSON 文件，分别命名为 cards.json、relics.json、potions.json、keywords.json、glossary.json、powers.json。另存 cards、relics 和 potions 的 ?lang=eng 结果为 cardsen.json、relicsen.json、potionsen.json。项目根目录用 Node 22 运行 node scripts/import-knowledge.js 源目录。检查导入数量与版本后重启服务。

## 战略工具

backend/src/knowledge/service.js 的 toolsFor(state) 为每次决策绑定当前快照。工具经过原 ReAct 注册中心、预算、缓存与追踪。get_potion、get_potions、search_potions、get_player_potions、get_card、get_cards、get_relic、get_relics、get_keyword、get_references、search_cards、search_relics、get_deck_details、get_player_relics 均可在 POST /api/knowledge 中以 {tool,args} 方式调试。列表默认 6 项，按 nextOffset 翻页。静态库的术语查询使用完整名称或 ID。

战略档案使用 damage、defense、startup、consistency、ceiling 五项定性判断，每项记录 status、evidence、concerns。模型自行选择补强优先级与可接受取舍。游戏状态不足时应标明未知。
