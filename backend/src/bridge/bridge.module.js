const { Module } = require("@nestjs/common");
const Bridge = require("./bridge.service");
class BridgeModule {}
Module({ providers: [Bridge], exports: [Bridge] })(BridgeModule);
module.exports = BridgeModule;
