const { Module } = require("@nestjs/common");
const Bridges = require("../bridge/bridge.module");
const Snapshots = require("../snapshot/snapshot.module");
const Bridge = require("../bridge/bridge.service");
const Store = require("../snapshot/snapshot.repository");
const Executor = require("../executor/executor.service");
const Executors = require("../executor/executor.module");
const Agents = require("../agents/agents.module");
const Registry = require("../agents/agent.registry");
const Strategy = require("../agents/strategy/strategy.agent");
const Session = require("./session.service");
const Controller = require("./studio.controller");
const Scheduler = require("./scheduler");
class OrchestratorModule {}
Module({
  imports: [Bridges, Snapshots, Agents, Executors],
  controllers: [Controller],
  providers: [
    {
      provide: Session,
      inject: [Bridge, Registry, Strategy, Store, Executor],
      useFactory: (...services) => new Session(...services),
    },
    {
      provide: Scheduler,
      inject: [Session],
      useFactory: (session) => new Scheduler(session),
    },
  ],
})(OrchestratorModule);
module.exports = OrchestratorModule;
