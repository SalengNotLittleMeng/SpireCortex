require("reflect-metadata");
const { NestFactory } = require("@nestjs/core");
const { port } = require("../../configs/settings");
async function createApp() {
  const app = await NestFactory.create(require("./app.module"), {
    logger: false,
    abortOnError: false,
  });
  app.use((req, res, next) => {
    const allowed = ["127.0.0.1:" + port, "localhost:" + port];
    if (
      port &&
      (!allowed.includes(req.headers.host) ||
        (req.method === "POST" &&
          !(
            req.path === "/api/panel" &&
            !req.headers.origin &&
            req.is("application/json")
          ) &&
          req.headers.origin !== "http://" + req.headers.host))
    )
      return res.sendStatus(403);
    next();
  });
  app.useStaticAssets(require("path").resolve(__dirname, "../../dist"));
  return app;
}
module.exports = createApp;
