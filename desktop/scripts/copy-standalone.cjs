const fs = require("node:fs");
const path = require("node:path");

// electron-builder tira node_modules de extraResources. O servidor Next precisa deles.
module.exports = async function copyStandalone(context) {
  const source = path.join(__dirname, "..", "resources", "standalone");
  const dest = path.join(context.appOutDir, "resources", "standalone");
  if (!fs.existsSync(path.join(source, "server.js"))) {
    throw new Error("Rode npm run prepare:server antes de empacotar.");
  }
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(source, dest, { recursive: true, dereference: true });
};
