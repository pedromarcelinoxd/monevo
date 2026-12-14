const fs = require("node:fs");
const path = require("node:path");

const version = process.argv[2] ?? "";
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Versão inválida. A tag é desktop-vX.Y.Z.");
  process.exit(1);
}

const file = path.join(__dirname, "..", "package.json");
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
pkg.version = version;
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
console.log(`desktop/package.json version ${version}`);
