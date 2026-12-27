const Resources = require("./resource.agent"),
  Planner = require("../coordination/planner");
const { Module } = require("@nestjs/common");
const Combat = require("./combat/combat.agent");
const Deck = require("./deck/deck.agent");
const Map = require("./map/map.agent");
const Rest = require("./rest/rest.agent");
const Shop = require("./shop/shop.agent");
const Event = require("./event/event.agent");
const Reward = require("./reward/reward.agent");
const Strategy = require("./strategy/strategy.agent");
const Registry = require("./agent.registry");
const Policies = require("../policies/policies.module");
const PolicyRegistry = require("../policies/policy.registry");

const scenes = { Combat, Deck, Map, Rest, Shop, Event, Reward };
const providers = Object.values(scenes);
class AgentsModule {}
Module({
  imports: [Policies],
  providers: [
    Strategy,
    ...providers.filter((agent) => agent !== Map),
    {
      provide: Map,
      useFactory: () => new Map(require("../evaluation/silent-pilot")),
    },
    Resources,
    {
      provide: Planner,
      inject: [Map, Event, Deck, Resources, Strategy],
      useFactory: (Map, Event, Deck, Resources, strategy) =>
        new Planner({ Map, Event, Deck, Resources }, strategy),
    },
    {
      provide: Registry,
      inject: [PolicyRegistry, Planner, ...providers],
      useFactory: (policies, planner, ...agents) =>
        new Registry(
          Object.fromEntries(
            Object.keys(scenes).map((name, index) => [name, agents[index]]),
          ),
          policies,
          planner,
        ),
    },
  ],
  exports: [Registry, Strategy],
})(AgentsModule);
module.exports = AgentsModule;
