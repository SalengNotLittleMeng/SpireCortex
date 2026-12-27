// 兼容原启动路径。
require("./scripts/build");
require("./backend/src/main")().then(async (app) => {
  app.enableShutdownHooks();
  await app.listen(require("./configs/settings").port, "127.0.0.1");
  console.log(await app.getUrl());
});
