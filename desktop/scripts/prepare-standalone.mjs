import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(desktopDir, "..");
const require = createRequire(import.meta.url);
const nextBin = path.join(repoRoot, "node_modules", "next", "dist", "bin", "next");
const standaloneSrc = path.join(repoRoot, ".next", "standalone");
const dest = path.join(desktopDir, "resources", "standalone");

const build = spawnSync(process.execPath, [nextBin, "build"], {
  cwd: repoRoot,
  stdio: "inherit",
  env: { ...process.env, CLARA_DESKTOP_STANDALONE: "1" },
});
if (build.status !== 0) process.exit(build.status ?? 1);

const serverJs = path.join(standaloneSrc, "server.js");
if (!fs.existsSync(serverJs)) {
  console.error("next build não gerou .next/standalone/server.js");
  process.exit(1);
}

fs.rmSync(dest, { recursive: true, force: true });
fs.mkdirSync(dest, { recursive: true });
// dereference: no Windows o standalone pode usar junction absoluto, que não viaja no instalador.
fs.cpSync(standaloneSrc, dest, { recursive: true, dereference: true });
fs.cpSync(path.join(repoRoot, "public"), path.join(dest, "public"), {
  recursive: true,
  dereference: true,
});
fs.cpSync(path.join(repoRoot, ".next", "static"), path.join(dest, ".next", "static"), {
  recursive: true,
  dereference: true,
});

const electronPath = require("electron");
const sqliteDir = path.join(dest, "node_modules", "better-sqlite3");
if (!fs.existsSync(sqliteDir)) {
  console.error("O standalone não incluiu better-sqlite3.");
  process.exit(1);
}

if (!sqliteLoads(electronPath, sqliteDir)) {
  console.log("Prebuild não carregou no Electron. Recompilando better-sqlite3 para este sistema.");
  const rebuildCli = require.resolve("@electron/rebuild/lib/cli.js");
  const electronVersion = require("electron/package.json").version;
  const rebuild = spawnSync(
    process.execPath,
    [
      rebuildCli,
      "--version",
      electronVersion,
      "--module-dir",
      path.join(dest, "node_modules"),
      "--only",
      "better-sqlite3",
      "--force",
    ],
    { stdio: "inherit" },
  );
  if (rebuild.status !== 0) process.exit(rebuild.status ?? 1);
  const built = path.join(sqliteDir, "build", "Release", "better_sqlite3.node");
  const prebuild = path.join(sqliteDir, "prebuilds", `${process.platform}-${process.arch}.node`);
  if (!fs.existsSync(built)) {
    console.error("Recompilação não gerou better_sqlite3.node");
    process.exit(1);
  }
  fs.copyFileSync(built, prebuild);
  if (!sqliteLoads(electronPath, sqliteDir)) {
    console.error("better-sqlite3 continua incompatível com o Node do Electron.");
    process.exit(1);
  }
}

if (process.platform === "darwin") assertDarwinPrebuilds(sqliteDir);

console.log("Servidor standalone pronto em desktop/resources/standalone");

function assertDarwinPrebuilds(sqliteDir) {
  const expected = { "darwin-arm64.node": "arm64", "darwin-x64.node": "x64" };
  for (const [name, arch] of Object.entries(expected)) {
    const found = machArch(path.join(sqliteDir, "prebuilds", name));
    if (found !== arch) {
      console.error(`Prebuild ${name} deveria ser Mach-O ${arch}, veio ${found ?? "ausente"}.`);
      process.exit(1);
    }
    console.log(`prebuild ${name} ok`);
  }
}

function machArch(file) {
  if (!fs.existsSync(file)) return null;
  const buf = fs.readFileSync(file);
  if (buf.length < 8) return null;
  const magic = buf.readUInt32LE(0);
  if (magic !== 0xfeedfacf) return null;
  const cpu = buf.readInt32LE(4);
  if (cpu === 0x0100000c) return "arm64";
  if (cpu === 0x01000007) return "x64";
  return null;
}

function sqliteLoads(electronPath, moduleDir) {
  const probe = `
    const Database = require(${JSON.stringify(moduleDir)});
    const db = new Database(":memory:");
    const row = db.prepare("select 1 as ok").get();
    if (!row || row.ok !== 1) process.exit(2);
    console.log("better-sqlite3 ok");
  `;
  const result = spawnSync(electronPath, ["-e", probe], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
    encoding: "utf8",
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.status !== 0 && result.stderr) process.stderr.write(result.stderr);
  return result.status === 0;
}
