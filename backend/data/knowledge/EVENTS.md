# 事件知识库

当前数据来自本机游戏 v0.113.1。events.json 的 events 保留简体中文事件和先古之民文本，包括占位与废弃记录。查询层排除占位、样例和废弃条目。templates 汇集普通选项、先古之民选项和遗物说明，供运行时按本地化键匹配。先古遗物的补充清单来自本项目 relics.json，不能据此推断某位先古之民一定提供某件遗物。

## 更新

在项目根目录运行以下命令，可在命令后追加游戏安装目录。

    node scripts/import-events.js
    node --test tests/event-agent.test.js

导入器只读取本地未加密资源。新增选项或中文文本变化会中断导入，需先在 event-effects.json 中逐条核实相应键。保留 title 和 description 原始格式，用于检测版本漂移。不要按数组序号绑定效果。更新版本时同时检查先古遗物清单和测试中的覆盖数量。

## 数据契约

- gains 表示资源或操作机会，costs 包括支付、诅咒与持续限制，effects 表示换页、战斗、重掷等状态变化。
- amount 可以是数值、ALL 或包含 variable 的对象。运行时优先使用现场文字提取值，再读取模组变量，无法确认时返回 null。target 可引用动态名称。trigger 标识未来生效条件，interval 表示触发间隔或次数条件。延迟遗物另有 combats 字段。
- 收益和代价不代表效用评分。projection 只估算可见的生命、上限、金币。伤害按未减免处理。随机结果、战斗结算、最大生命变化引发的回血、特殊被动交互均需后续观测。
- 搜索工具 search_events 支持 keyword、offset、limit 和 relicOptions。get_event 支持 eventId 和可选的 page。进入事件时自动调用 event，随后可用 compareEvent 比较 1 到 3 个合法 actionIds，调整 reserveHp、reserveGold 或 routes。路线与当前动作绑定，最终提交由战略层校验。
- 部分小游戏、特殊商店及后续选牌由其他界面处理。静态文本不代表可执行动作，始终以当页模组上报的合法命令为准。
