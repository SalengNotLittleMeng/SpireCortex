const { Module } = require("@nestjs/common");
const Bridges = require("../bridge/bridge.module");
const Snapshots = require("../snapshot/snapshot.module");
const Bridge = require("../bridge/bridge.service");
const Store = require("../snapshot/snapshot.repository");
const Executor = require("../executor/executor.service");
class ExecutorModule {}
Module({
  imports: [Bridges, Snapshots],
  providers: [
    {
      provide: Executor,
      inject: [Bridge, Store],
      useFactory: (bridge, store) => new Executor(bridge, store),
    },
  ],
  exports: [Executor],
})(ExecutorModule);
module.exports = ExecutorModule;
