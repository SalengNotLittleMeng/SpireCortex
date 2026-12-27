const { Buffer } = require("node:buffer");
const fs = require("node:fs");
const path = require("node:path");
// Read only the directory and selected localization entries from an unencrypted Godot 4 PCK.
module.exports = function read(game, pattern) {
  const fd = fs.openSync(path.join(game, "SlayTheSpire2.pck"), "r");
  try {
    function bytes(pos, len) {
      const b = Buffer.alloc(len);
      if (fs.readSync(fd, b, 0, len, pos) !== len)
        throw Error("Incomplete PCK");
      return b;
    }
    const header = bytes(0, 40);
    if (
      header.toString("ascii", 0, 4) !== "GDPC" ||
      header.readUInt32LE(4) !== 3 ||
      header.readUInt32LE(20) & 1
    )
      throw Error("Unsupported PCK");
    const base = Number(header.readBigUInt64LE(24)),
      offset = Number(header.readBigUInt64LE(32));
    const dir = bytes(offset, fs.fstatSync(fd).size - offset);
    const result = {};
    let pos = 4;
    for (let i = 0; i < dir.readUInt32LE(); i++) {
      const len = dir.readUInt32LE(pos);
      pos += 4;
      const name = dir.toString("utf8", pos, pos + len).replaceAll("\0", "");
      pos += len;
      if (pattern.test(name)) {
        if (dir.readUInt32LE(pos + 32) & 1) throw Error("Encrypted entry");
        result[name] = bytes(
          base + Number(dir.readBigUInt64LE(pos)),
          Number(dir.readBigUInt64LE(pos + 8)),
        )
          .toString("utf8")
          .replace(/^\uFEFF/, "");
      }
      pos += 36;
    }
    return result;
  } finally {
    fs.closeSync(fd);
  }
};
