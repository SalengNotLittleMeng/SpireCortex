# 模块与扩展指南

在项目根目录用 PowerShell 运行。start.cmd 启动时重建 dist，直接修改 frontend/src 下的 JSX 和 CSS 即可。

    $node = '.\node_modules\node-win-x64\bin\node.exe'
    & $node --test tests/studio.test.js
    & $node scripts/build.js
    & $node node_modules/eslint/bin/eslint.js backend frontend tests scripts configs
    & $node node_modules/prettier/bin/prettier.cjs --write backend frontend tests scripts configs

## 决策流程

React 通过 services/api.js 请求 GET /api 和 POST /api。请求包含 op、可选的 id 和 policy。step 和 start 需要当前快照 id。启动默认离线，浏览器共享一个会话。

1. orchestrator/studio.controller 接收请求，session.service 控制模式、暂停和并发。scheduler 驱动自动执行。
2. bridge/bridge.service 选择真实游戏、演示或回放。新增来源实现 read()、execute(command)，在 connect 里注册。core/normalize 生成候选动作。
3. agents/strategy 记录初始生命和战斗净损血，提供 goal、safe、reserve、report。回放沿用历史 context。
4. agents/agent.registry 分派场景，base.agent 评分并传递副本给策略。providers 负责模型通信，prompts 按场景加载。
5. executor 重新读取局面、校验命令并去重。暂停无法撤回已发出的指令。
6. snapshot/snapshot.repository 使用原有 SQLite log 表。回放重算新增记录。选择语言模型时重算仍会调用外部服务。

## 新增战斗模型

在 backend/src/policies 新增策略，保持模型只输出合法动作 ID。

    class CombatPolicy {
      name = "combat-model";
      constructor(model) { this.model = model; }
      async choose({ state, strategy, legalActions, ranked }) {
        const id = await this.model.predict(state, strategy, legalActions);
        return { id, reason: "战斗模型推荐" };
      }
    }

在 policies.module.js 的工厂中调用 registry.register(new CombatPolicy(model))，通过 Nest 注入 model。把 configs/settings.js 中的 policies 改成 { Combat: "combat-model" }。指定场景配置优先于界面选择，其他场景沿用界面策略。排序分数来自规则，不能解释为模型胜率。

## 新增场景

在 core/normalize 加入场景和命令映射。继承 BaseAgent 实现 score(action,state,strategy)，加入 agents.module 的 scenes。添加 prompts 下同名小写提示词、frontend/src/scenes.js 显示名和测试样例。未知场景会暂停。
