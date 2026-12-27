using System;
using System.Text;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using Godot;
using MegaCrit.Sts2.Core.Modding;
using MegaCrit.Sts2.Core.Runs;

namespace Sts2Agent;

[ModInitializer(nameof(Initialize))]
public static class Plugin
{
    private static readonly System.Net.Http.HttpClient Client = new(new HttpClientHandler
    {
        UseProxy = false, AllowAutoRedirect = false
    }) { Timeout = TimeSpan.FromSeconds(3) };

    private static CanvasLayer? layer;
    private static Label? message;
    private static Button? resumeShop;
    private static bool resumeRequested;
    private static Task<string>? pending;
    private static ulong next;
    private static bool pressed;
    private static string previous = "";

    public static void Initialize()
    {
        if (Engine.GetMainLoop() is SceneTree tree)
            tree.ProcessFrame += Frame;
    }

    // 所有游戏数据和 Godot 控件都只在游戏线程读写。
    private static void Frame()
    {
        try
        {
            if (layer == null || !GodotObject.IsInstanceValid(layer))
                Mount((SceneTree)Engine.GetMainLoop());
            bool down = Input.IsKeyPressed(Key.F8);
            if (down && !pressed) layer!.Visible = !layer.Visible;
            pressed = down;

            if (pending != null && pending.IsCompleted)
            {
                message!.Text = pending.GetAwaiter().GetResult();
                if (resumeShop != null) resumeShop.Visible = message.Text.StartsWith("商店推理已暂停");
                pending = null;
            }
            if (Time.GetTicksMsec() < next || pending != null) return;
            next = Time.GetTicksMsec() + 1200;
            var run = RunManager.Instance?.DebugOnlyGetState();
            string raw = run == null ? "{\"context\":\"main_menu\"}" :
                run.Players.Count != 1 ? "{\"context\":\"multiplayer\"}" :
                GameStateSerializer.Serialize();
            if (raw != previous) message!.Text = "局面更新中…";
            previous = raw;
            if (resumeRequested)
            {
                resumeRequested = false;
                raw = raw[..^1] + ",\"resumeShop\":true}";
            }
            pending = Sync(raw);
        }
        catch (Exception e)
        {
            next = Time.GetTicksMsec() + 3000;
            if (message != null) message.Text = "读取失败 · " + e.GetType().Name;
        }
    }

    private static void Mount(SceneTree tree)
    {
        layer = new CanvasLayer { Layer = 99 };
        var box = new PanelContainer { Position = new Vector2(20, 94),
            MouseFilter = Control.MouseFilterEnum.Ignore };
        var style = new StyleBoxFlat { BgColor = new Color("102426ed") };
        style.SetCornerRadiusAll(12);
        style.SetContentMarginAll(16);
        box.AddThemeStyleboxOverride("panel", style);
        var stack = new VBoxContainer { MouseFilter = Control.MouseFilterEnum.Ignore };
        var title = new Label { Text = "SPIRE  /  AI      ·      F8 显示或隐藏",
            Modulate = new Color("8de6c1"), MouseFilter = Control.MouseFilterEnum.Ignore };
        message = new Label { Text = "连接本地工作台…", CustomMinimumSize = new Vector2(340, 0),
            AutowrapMode = TextServer.AutowrapMode.WordSmart, MouseFilter = Control.MouseFilterEnum.Ignore };
        message.AddThemeFontSizeOverride("font_size", 18);
        stack.AddChild(title);
        stack.AddChild(message);
        resumeShop = new Button { Text = "按当前情况继续推理", Visible = false, FocusMode = Control.FocusModeEnum.None };
        resumeShop.Pressed += () => { resumeShop.Visible = false; resumeRequested = true; next = 0; };
        stack.AddChild(resumeShop);
        box.AddChild(stack);
        layer.AddChild(box);
        tree.Root.AddChild(layer);
    }

    private static async Task<string> Sync(string raw)
    {
        try
        {
            using var body = new StringContent(raw, Encoding.UTF8, "application/json");
            using var response = await Client.PostAsync("http://127.0.0.1:3717/api/panel", body).ConfigureAwait(false);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadAsStringAsync().ConfigureAwait(false);
        }
        catch { return "工作台离线 · 正在重连\n127.0.0.1:3717"; }
    }

    public static void Log(string text) { }
    public static void LogDebug(string text) { }
    public static void LogError(string text) => GD.PushWarning(text);
}

