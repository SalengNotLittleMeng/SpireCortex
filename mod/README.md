# SpireStudio · v0.2

适配 Steam Windows x64 v0.113.1。将 SpireStudio.dll 和 SpireStudio.json 放在游戏的 mods/SpireStudio/。启动工作台和游戏，首次按游戏提示启用模组。F8 切换提示面板显示。模组每 1.2 秒向 http://127.0.0.1:3717/api/panel 发送局面，5 秒未收到心跳时网页标记为离线。隐藏面板不会暂停同步。

网页「接入面板 · DeepSeek」会按新局面调用官方 API 并产生费用。使用「本地规则」无需联网。「暂停」停止新决策。仅支持单人提示，不执行游戏操作。旧版桥接按钮仅适用于单独的 57541 服务。

默认使用 deepseek-flash，可用 DEEPSEEK_MODEL 和 DEEPSEEK_API_KEY 环境变量覆盖。当前机器另有 Windows 用户加密凭据，未打包到项目。模型由 NestJS 调用。最近 100 条运行日志保存在内存，分析快照写入 SQLite。

## 编译与来源

在 Windows PowerShell 中运行 build.ps1，使用 Microsoft.Net.Compilers.Toolset 4.14.0 的 net472/csc.exe，可传入 -Compiler 和 -Game。仅引用本机游戏程序集。vendor 为 [ndwang/sts2-ai-mod](https://github.com/ndwang/sts2-ai-mod) 的 MIT 授权适配代码，许可见 vendor/LICENSE。未启用原项目 HTTP 监听、自动操作和 Harmony 补丁。房间读取、战斗阶段和商品接口已针对本机调整。宝箱自动继续不可用。
