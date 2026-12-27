const fixtures = require("./fixtures");
class Mock {
  i = 0;
  read() {
    return fixtures[this.i] || { context: "game_over" };
  }
  execute() {
    this.i++;
  }
}
module.exports = Mock;
