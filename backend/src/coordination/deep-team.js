const { span } = require("../tracing/trace.service");
const { createDeepAgent } = require("deepagents");
const {
  BaseChatModel,
} = require("@langchain/core/language_models/chat_models");
const { AIMessage } = require("@langchain/core/messages");
const { RunnableLambda } = require("@langchain/core/runnables");
// 确定性派发一次 task 批次。只有战略汇总可消耗模型额度。
class PlanningModel extends BaseChatModel {
  constructor(names, plan) {
    super({});
    this.names = names;
    this.plan = plan;
  }
  _llmType() {
    return "spire-planning";
  }
  bindTools() {
    return this;
  }
  async _generate(messages) {
    const results = messages.filter((m) => m.type === "tool");
    let message;
    if (!results.length) {
      message = new AIMessage({
        content: "",
        tool_calls: this.names.map((name) => ({
          id: "analysis_" + name,
          name: "task",
          type: "tool_call",
          args: {
            subagent_type: name,
            description: "分析当前局面的" + name + "信息",
          },
        })),
      });
    } else {
      const reports = {};
      for (const result of results) {
        const report = JSON.parse(result.content);
        reports[report.name] = report;
      }
      if (this.names.some((name) => !reports[name]))
        throw Error("专业报告不完整");
      message = new AIMessage(JSON.stringify(await this.plan(reports)));
    }
    return { generations: [{ text: message.text, message }] };
  }
}
module.exports = async function runTeam(agents, input, plan) {
  const subagents = Object.entries(agents).map(([name, agent]) => ({
    name,
    description: name + " 局面分析",
    runnable: RunnableLambda.from(async () => {
      const start = Date.now();
      const data = await span(name, { scene: input.state.scene }, () =>
        agent.analyze(structuredClone(input)),
      );
      return {
        messages: [
          new AIMessage(JSON.stringify({ name, data, ms: Date.now() - start })),
        ],
      };
    }),
  }));
  const team = createDeepAgent({
    model: new PlanningModel(Object.keys(agents), plan),
    subagents,
    generalPurposeAgent: false,
    systemPrompt: "完成专业分析后汇总战略。",
  });
  const output = await team.invoke(
    { messages: [{ role: "user", content: "开始联合规划" }] },
    { recursionLimit: 10 },
  );
  return JSON.parse(output.messages.at(-1).text);
};
