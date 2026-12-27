const { Module } = require("@nestjs/common");
class AppModule {}
Module({ imports: [require("./orchestrator/orchestrator.module")] })(AppModule);
module.exports = AppModule;
