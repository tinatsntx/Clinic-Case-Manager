const fs = require("fs");
const path = require("path");

const source = path.join(__dirname, "..", "src", "db", "migrations");
const target = path.join(__dirname, "..", "dist", "db", "migrations");

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
for (const entry of fs.readdirSync(source)) {
  fs.copyFileSync(path.join(source, entry), path.join(target, entry));
}
