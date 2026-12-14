const { spawn } = require("node:child_process");
const electron = require("electron");

const mode = process.argv[2];
if (!["dev", "prod", "smoke"].includes(mode)) {
  console.error("Modo invalido. Use dev, prod ou smoke.");
  process.exit(1);
}

// xvfb só no teste headless. O app instalado não recebe --no-sandbox.
if (
  mode === "smoke" &&
  process.platform === "linux" &&
  !process.env.DISPLAY &&
  !process.env.CLARA_DESKTOP_SMOKE_INNER
) {
  const child = spawn("xvfb-run", ["-a", process.execPath, __filename, "smoke"], {
    stdio: "inherit",
    env: { ...process.env, CLARA_DESKTOP_SMOKE_INNER: "1" },
  });
  child.on("exit", (code) => process.exit(code ?? 1));
  child.on("error", () => process.exit(1));
} else {
  const env = { ...process.env };
  if (!env.npm_node_execpath) env.npm_node_execpath = process.execPath;
  if (mode === "prod") env.CLARA_DESKTOP_PROD = "1";
  if (mode === "smoke") env.CLARA_DESKTOP_SMOKE = "1";

  const args = ["."];
  if (mode === "smoke") args.push("--disable-gpu", "--no-sandbox");

  const child = spawn(electron, args, { stdio: "inherit", env });
  child.on("exit", (code) => process.exit(code ?? 1));
  child.on("error", () => process.exit(1));
}
