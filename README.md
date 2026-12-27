# SpireCortex｜《杀戮尖塔 2》混合 Agent 决策自动化框架（Harness）

SpireCortex 会跟踪单人对局，在选路线、拿牌、逛商店、处理事件和休息时给出建议。你可以在游戏面板里看推荐，也可以打开网页工作台，检查候选动作、卡组评估、局内记忆和决策日志。

**自动化覆盖局面采集、分析和建议更新。** 随仓库提供的 SpireStudio Mod 只读，实际操作由玩家完成。战斗中系统只观察，不自动出牌。默认使用本地规则，体验演示无需游戏或 API Key。

[快速启动](#快速启动) · [技术架构](#技术架构) · [接入游戏](#接入游戏) · [启用 DeepSeek](#启用-deepseek) · [开发与排错](#开发与排错)

## 快速启动

### 环境依赖

| 使用场景 | 需要准备 |
| --- | --- |
| 本地工作台 | Windows x64、Git、Node.js 22.x 和 npm。项目锁定了 Windows 版 Node 和 esbuild，以下命令使用 PowerShell |
| 单人游戏面板 | Steam 版《杀戮尖塔 2》，当前适配版本为 v0.113.1。另需本机游戏程序集和 Roslyn C# 编译器 |
| 模型推理 | 可选。准备 DeepSeek API Key 和网络连接，调用按用量计费 |

React、NestJS、Deep Agents、ONNX Runtime 等依赖通过 npm 安装。SQLite 使用 Node 内置的 `node:sqlite`，无需另装数据库或 Python。

### 先运行离线演示

```powershell
git clone https://github.com/SalengNotLittleMeng/SpireCortex.git
cd SpireCortex
npm ci
.\start.cmd
```

已经有源码时，直接在包含 `package.json` 的根目录执行最后两条命令。首次安装需联网，之后可双击 `start.cmd`。

1. 等终端打印地址，打开 [http://127.0.0.1:3717](http://127.0.0.1:3717)。
2. 点击右上方的 **调试**，确认显示 **离线演示**，保留 **本地规则**。
3. 单步切换样本，查看推荐和候选评分。演示按固定顺序读取样本，选择不同动作不会生成新的游戏分支。
4. 可在历史快照中查看旧局面。重算会新增分析记录，不会向游戏发出指令。结束时在启动窗口按 `Ctrl+C`。

`start.cmd` 使用 npm 安装到项目内的 Node 22。每次启动时，[server.js](server.js) 先用 esbuild 打包 React 页面到 `dist/`，再启动 NestJS 服务，仅监听 `127.0.0.1`。无需另开前端进程。

## 技术架构

这里的 **Harness** 负责把游戏状态、Agent、评估工具和决策记录连接起来。混合决策有两条路径，既可以在本地完成评分，也可以让模型按需调用工具。两条路径共用场景专家和局内信息。

```mermaid
flowchart TD
    A["离线样本 / 只读 Mod / 历史快照"] --> B["Bridge · 读取与标准化"]
    B --> C["会话调度与决策过滤"]
    C --> D["Planner · 分派场景与策略"]
    M["局内记忆 · 地图、构筑、生命变化"] --> D
    D --> E["本地规则 · 候选评分与专家汇总"]
    D --> F["DeepSeek · ReAct 工具调用"]
    F -. 推理失败时回退 .-> E
    E --> G["场景专家与评估工具"]
    F --> G
    G --> H["推荐、理由与候选比较"]
    H --> I["React 工作台 / 游戏提示面板"]
    H --> J["SQLite 快照与决策追踪"]
```

| 模块 | 核心职责 | 源码 |
| --- | --- | --- |
| 状态接入 | 切换演示、面板、回放和独立桥接服务，统一局面与候选动作 | [bridge](backend/src/bridge) · [core](backend/src/core) |
| 调度与过滤 | 管理会话、暂停和并发。识别战斗、唯一可达路线等无需推理的局面 | [orchestrator](backend/src/orchestrator) |
| 规划与协作 | 本地路径用 Deep Agents 编排专家任务。模型路径通过 ReAct 获取工具结果，受时间和用量限制，异常时尝试恢复或回退 | [planner.js](backend/src/coordination/planner.js) · [react-engine.js](backend/src/coordination/react-engine.js) |
| 场景专家 | 分别处理地图、卡组、奖励、商店、事件和休息，结合整局战略比较选项 | [agents](backend/src/agents) · [工具注册表](backend/src/coordination/tool-registry.js) |
| 局内记忆 | 跟踪章节地图、卡组变化与实际损血，分开记录观测事实和建议 | [memory](backend/src/memory) |
| 数值评估 | 估算战力、卡牌边际收益和路线风险。符合条件时可使用静默猎手的实验性 ONNX 损血模型 | [evaluation](backend/src/evaluation) · [模型适用条件](backend/src/evaluation/silent-pilot.js) |
| 展示与复盘 | 展示决策日志、工具调用和历史快照。快照持久化到 SQLite，运行追踪保存在内存中 | [frontend](frontend/src) · [snapshot](backend/src/snapshot) · [tracing](backend/src/tracing) |

例如，地图出现两条可选路线时，系统先读取当前生命、卡组和已知地图，再评估沿途战斗风险与补给机会。只有一个可达节点时，过滤器会直接指出唯一选择。损血模型给出的是估计值，无法保证某场战斗的结果。

## 接入游戏

仅体验网页演示可跳过本节。仓库提供 Mod 源码和清单，DLL 需要在本机编译。

1. 在 Steam 中浏览游戏本地文件，找到包含 `data_sts2_windows_x86_64` 的安装目录。
2. 下载并解压 [Microsoft.Net.Compilers.Toolset 4.14.0](https://www.nuget.org/packages/Microsoft.Net.Compilers.Toolset/4.14.0)，找到 `tasks\net472\csc.exe`。编译器需可运行该版本的 .NET Framework。
3. 关闭游戏，在项目根目录执行以下命令，按本机情况替换前两行路径。

```powershell
$game = 'D:\Steam\steamapps\common\Slay the Spire 2'
$csc = 'D:\Tools\Roslyn\tasks\net472\csc.exe'
.\mod\build.ps1 -Game $game -Compiler $csc
$target = Join-Path $game 'mods\SpireStudio'
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item .\mod\SpireStudio.dll, .\mod\SpireStudio.json -Destination $target
```

4. 启动工作台，再启动游戏，按游戏提示启用 SpireStudio，进入单人对局。
5. 打开网页的 **调试 → STEAM / 游戏面板**，看到 **在线** 后选择 **本地规则**。游戏中按 **F8** 切换面板显示，隐藏面板仍会同步。

[Panel.cs](mod/Panel.cs) 约每 1.2 秒向 `http://127.0.0.1:3717/api/panel` 上报局面，超过 5 秒没有心跳会显示离线。旧版桥接功能需要单独运行 `57541` 服务，使用随附 Mod 时无需启动它。详见 [Mod 编译与来源](mod/README.md)。

## 启用 DeepSeek

先停止已有服务。在 PowerShell 里输入密钥并启动工作台，避免将密钥明文写入脚本或命令历史。

```powershell
$credential = Get-Credential -UserName 'DeepSeek' -Message '在密码栏输入 API Key'
$env:DEEPSEEK_API_KEY = $credential.GetNetworkCredential().Password
try { .\start.cmd } finally {
    Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue
    Remove-Variable credential -ErrorAction SilentlyContinue
}
```

服务每次启动默认关闭付费调用。在主页选择 **启用 DeepSeek**，或在调试页开启 **模型调用** 后选择 **接入面板 · DeepSeek**。主页开关从下一个决策节点生效。所有标签页共享同一服务会话。

> 启用后，局面和决策上下文会发送给模型服务，新局面和手动重算都可能产生费用。关闭开关无法撤回已发送的请求。请勿提交密钥、`.local/` 或本地数据库。

| 环境变量 | 默认值或用途 |
| --- | --- |
| `PORT` | `3717`。随附 Mod 固定访问此端口，实机模式请保留默认值 |
| `DB` | `studio.sqlite`，用于保存本地快照 |
| `DEEPSEEK_API_KEY` | 模型凭据。未设置时，提供器会尝试读取本机 Windows 加密凭据 |
| `DEEPSEEK_MODEL` | 代码默认值为 `deepseek-flash`，可按账号可用模型覆盖 |
| `SPIRE_PILOT` | 设为 `0` 禁用实验性损血模型。启用时仍会检查角色、版本、进阶和局面数据 |

## 开发与排错

以下命令使用项目内的 Node，避免系统版本差异。

```powershell
$node = '.\node_modules\node-win-x64\bin\node.exe'
& $node --version
& $node scripts/build.js
& $node --test tests/studio.test.js
& $node --test 'tests/*.test.js'
```

| 现象 | 检查方式 |
| --- | --- |
| 找不到 `node.exe` 或无法加载 `node:sqlite` | 确认在 Windows x64 项目根目录完成 `npm ci`，用 `start.cmd` 启动。`npm start` 使用系统 Node |
| 首页无法访问 | 检查终端是否有构建错误或 `EADDRINUSE`，确认只启动了一个工作台，访问终端打印的地址 |
| 网页一直等待游戏 | 检查 DLL 和 JSON 是否放在同一 Mod 目录、游戏是否启用模组、工作台是否监听 3717 |
| 模型按钮不可用 | 检查付费调用开关和面板心跳。密钥应在启动服务的同一终端设置 |
| 战斗中没有出牌建议 | 当前 [决策过滤器](backend/src/orchestrator/decision-filter.js) 跳过战斗与战斗手牌选择，进入奖励等选择界面后再分析 |

### 深入阅读

[架构与扩展](docs/architecture.md) · [战略决策](docs/strategy.md) · [战力评估](docs/power.md) · [卡牌影响](docs/card-impact.md) · [商店会诊](docs/shop-consultation.md) · [知识库](docs/knowledge.md)

Mod 的适配代码来自 [ndwang/sts2-ai-mod](https://github.com/ndwang/sts2-ai-mod)，许可见 [MIT License](mod/vendor/LICENSE)。游戏程序集需从本机安装目录引用。
