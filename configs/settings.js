module.exports = {
  port: Number(process.env.PORT || 3717),
  database: process.env.DB || "studio.sqlite",
  interval: 1600,
  modUrl: "http://127.0.0.1:57541/",
  policies: {},
};
