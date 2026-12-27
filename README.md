# SpireCortex · 尖塔研习室 · Windows x64
首次使用请在项目根目录执行 `npm ci`。双击 start.cmd，打开 http://127.0.0.1:3717 。关闭启动窗口停止服务。本地 Node 由 npm 安装。重装依赖时在本目录使用 npm ci --prefix . 。单元测试使用 node_modules\node-win-x64\bin\node.exe --test tests/studio.test.js。

默认离线演示。执行一步按固定样本顺序切换，自动模式每 1.6 秒尝试一步，结束暂停。演示不模拟动作后果。右侧快照从 SQLite 最近 50 条记录中加载，重算会生成新记录，禁止执行。重置演示或连接游戏退出回放。暂停后重新分析恢复提示。暂停无法撤回已发出的命令。

## Steam 游戏面板与 DeepSeek

请查看 [安装与配置](mod/README.md) 及 [架构与扩展指南](docs/architecture.md)。

## 调试费用控制
后端每次启动默认禁止模型请求。开启授权后再选择 DeepSeek。开关在所有标签页间共享，页面刷新不重算。关闭时取消等待中的请求，已发送请求仍可能计费。关闭后如已暂停，点重新分析恢复本地提示。请勿分享 .local 目录。

