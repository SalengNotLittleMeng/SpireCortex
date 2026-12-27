const { Module } = require("@nestjs/common");
const Providers = require("../providers/providers.module");
const OpenAI = require("../providers/openai.provider");
const Rule = require("./rule.policy");
const LLM = require("./llm.policy");
const Registry = require("./policy.registry");
class PoliciesModule {}
Module({
  imports: [Providers],
  providers: [
    {
      provide: Registry,
      inject: [OpenAI],
      useFactory: (provider) => {
        const registry = new Registry();
        registry.register(new Rule());
        registry.register(new LLM(provider));
        return registry;
      },
    },
  ],
  exports: [Registry],
})(PoliciesModule);
module.exports = PoliciesModule;
