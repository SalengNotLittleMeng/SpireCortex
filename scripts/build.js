const fs = require("node:fs");
fs.mkdirSync("dist", { recursive: true });
require("esbuild").buildSync({
  entryPoints: ["frontend/src/main.jsx"],
  bundle: true,
  outfile: "dist/app.js",
  minify: false,
});
fs.copyFileSync("frontend/index.html", "dist/index.html");
fs.copyFileSync("frontend/src/styles/studio.css", "dist/style.css");
