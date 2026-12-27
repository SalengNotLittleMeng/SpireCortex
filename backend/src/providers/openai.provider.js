const { execFileSync } = require("node:child_process");
const path = require("node:path");
function credential() {
  if (process.env.DEEPSEEK_API_KEY) return process.env.DEEPSEEK_API_KEY;
  try {
    return execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "[Console]::Write([Net.NetworkCredential]::new('',(Get-Content -LiteralPath $env:SPIRE_SECRET | ConvertTo-SecureString)).Password)",
      ],
      {
        windowsHide: true,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        env: {
          PSModulePath: path.join(
            process.env.SystemRoot,
            "System32/WindowsPowerShell/v1.0/Modules",
          ),
          SystemRoot: process.env.SystemRoot,
          USERPROFILE: process.env.USERPROFILE,
          SPIRE_SECRET: path.resolve(__dirname, "../../../.local/model.dpapi"),
        },
      },
    ).trim();
  } catch {
    throw Error("请配置 DEEPSEEK_API_KEY");
  }
}
module.exports = class DeepSeekProvider {
  async complete(messages, deadline, remainingTokens = Infinity) {
    messages = require("./order-messages")(messages);
    const totals = { total_tokens: 0, prompt_tokens: 0, completion_tokens: 0 };
    for (let attempt = 0; attempt < 2; attempt++) {
      const diagnostic = { retryCount: attempt };
      const request = attempt
        ? [
            ...messages,
            {
              role: "user",
              content:
                "上一次响应不是完整的 JSON 对象。请重新生成符合原协议的单个合法 JSON 对象，禁止 Markdown 和说明文字。",
            },
          ]
        : messages;
      try {
        const result = await this.attempt(request, deadline, diagnostic);
        if (attempt)
          for (const key of Object.keys(totals))
            result.usage[key] = (result.usage[key] || 0) + totals[key];
        return result;
      } catch (error) {
        for (const key of Object.keys(totals))
          totals[key] += diagnostic.usage?.[key] || 0;
        error.usage = totals;
        if (
          !error.invalidResponse ||
          attempt ||
          deadline?.aborted ||
          totals.total_tokens >= remainingTokens
        )
          throw error;
      }
    }
  }
  async attempt(messages, deadline, diagnostic) {
    deadline?.throwIfAborted();

    const signal = require("./model-gate").signal();
    const active = require("../tracing/trace.service").scope.getStore()?.active;
    active?.check();
    const model = process.env.DEEPSEEK_MODEL || "deepseek-flash";
    return require("../tracing/trace.service").recordRequest(
      messages,
      model,
      async (recordUsage) => {
        const response = await fetch(
          "https://api.deepseek.com/chat/completions",
          {
            method: "POST",
            redirect: "error",
            headers: {
              Authorization: "Bearer " + credential(),
              "Content-Type": "application/json",
            },
            signal: AbortSignal.any([
              signal,
              ...(active?.abort ? [active.abort.signal] : []),
              ...(deadline ? [deadline] : []),
              AbortSignal.timeout(30000),
            ]),
            body: JSON.stringify({
              model,
              messages,
              thinking: { type: "disabled" },
              response_format: { type: "json_object" },
              max_tokens: deadline ? 2400 : 400,
            }),
          },
        );
        if (!response.ok) throw Error("DeepSeek HTTP " + response.status);
        const data = await response.json();
        diagnostic.usage = data.usage || {};
        recordUsage?.(data.usage);
        const {
          cardReviews,
          deckReview,
          shopReview,
          decision,
          strategy,
          monitoring,
          situationReview,
          rewardIntent,
          survivalGap,
          id,
          goal,
          reason,
          calls,
          summary,
          uncertainty,
        } = require("./json-response")(data.choices?.[0], diagnostic);
        return {
          cardReviews,
          deckReview,
          shopReview,
          decision,
          strategy,
          monitoring,
          situationReview,
          rewardIntent,
          survivalGap,
          id,
          goal,
          reason,
          calls,
          summary,
          uncertainty,
          usage: { ...data.usage },
        };
      },
      diagnostic,
    );
  }
};

