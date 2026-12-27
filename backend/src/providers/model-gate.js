// 权限只在当前工作台进程有效。启动时不读取上次的授权。
let controller = null;
module.exports = {
  get enabled() {
    return controller !== null;
  },
  enable() {
    controller ??= new AbortController();
  },
  disable() {
    controller?.abort();
    controller = null;
  },
  signal() {
    if (!controller) throw Error("模型调用已关闭");
    return controller.signal;
  },
};
