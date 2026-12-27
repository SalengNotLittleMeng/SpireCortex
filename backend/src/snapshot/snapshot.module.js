const { Module } = require("@nestjs/common");
const Store = require("./snapshot.repository");
class SnapshotModule {}
Module({ providers: [Store], exports: [Store] })(SnapshotModule);
module.exports = SnapshotModule;
