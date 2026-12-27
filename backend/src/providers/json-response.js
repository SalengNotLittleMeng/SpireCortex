// Never manufacture missing fields, closing braces, action IDs or numeric values.
function parseObject(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw Error("需要 JSON 对象");
  return parsed;
}
// 只接受完整根对象之后的多余闭括号。字符串中的括号和转义不参与计数。
function stripExtraClosers(text) {
  if (!text.startsWith("{")) return text;
  let depth = 0,
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === "\\") {
      i++;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (quoted) continue;
    if (ch === "{") depth++;
    if (ch === "}" && --depth === 0) {
      const tail = text.slice(i + 1);
      return /^[}\]\s]+$/.test(tail) ? text.slice(0, i + 1) : text;
    }
  }
  return text;
}
function parseResponse(choice, diagnostic) {
  const raw = choice?.message?.content;
  diagnostic.finishReason = choice?.finish_reason ?? null;
  diagnostic.rawContent = typeof raw === "string" ? raw : null;
  diagnostic.repairResult = "未修复";
  try {
    if (typeof raw !== "string" || !raw.trim()) throw Error("缺少公开响应正文");
    if (choice.finish_reason === "length") throw Error("输出被截断");
    const value = parseObject(raw);
    diagnostic.repairResult = "无需修复";
    return value;
  } catch (error) {
    diagnostic.parseError = error.message;
    if (typeof raw === "string" && choice.finish_reason !== "length") {
      const fenced = raw.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
      const normalized = (fenced?.[1] ?? raw.trim()).replace(
        /"(?:\\.|[^"\\])*"|,\s*(?=[}\]])/g,
        (v) => (v.startsWith(",") ? "" : v),
      );
      const cleaned = stripExtraClosers(normalized.trim());
      if (cleaned !== raw) {
        try {
          const value = parseObject(cleaned);
          diagnostic.repairResult =
            cleaned !== normalized.trim()
              ? "已移除根对象后的多余闭括号"
              : "已移除格式包装或尾逗号";
          return value;
        } catch {
          /* Keep the original parse error for diagnosis. */
        }
      }
    }
    diagnostic.repairResult = "失败";
    const failure = Error("DeepSeek 返回格式错误 · " + diagnostic.parseError);
    failure.invalidResponse = true;
    throw failure;
  }
}
module.exports = parseResponse;
