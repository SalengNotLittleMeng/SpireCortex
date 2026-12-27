const { Module } = require("@nestjs/common");
const OpenAI = require("./openai.provider");
class ProvidersModule {}
Module({ providers: [OpenAI], exports: [OpenAI] })(ProvidersModule);
module.exports = ProvidersModule;
