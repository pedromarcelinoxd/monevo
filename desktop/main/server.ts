import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { parseEnvFile } from "./env-file";

export type ServerMode = "dev" | "prod";

export type FinanceServer = {
  port: number;
  url: string;
  stop: () => Promise<void>;
};

type StartOptions = {
  mode: ServerMode;
  repoRoot: string;
  serverEntry?: string;
  preferredPort: number;
  databasePath?: string;
  envFiles: string[];
  logFile: string;
  nodeBinary: string;
  electronBinary: string;
  pluggyBroker?: { url: string; token: string };
};

export async function startFinanceServer(options: StartOptions): Promise<FinanceServer> {
  const port = await findFreePort(options.preferredPort);
  const url = `http://127.0.0.1:${port}`;
  fs.mkdirSync(path.dirname(options.logFile), { recursive: true });
  const log = fs.createWriteStream(options.logFile, { flags: "a" });
  const env = buildEnv(options, port);
  const child = spawnServer(options, env, log);
  try {
    await waitUntilReady(url, child, options.mode === "dev" ? 180_000 : 60_000);
  } catch (error) {
    await stopChild(child);
    log.end();
    throw error;
  }
  return {
    port,
    url,
    stop: async () => {
      await stopChild(child);
      log.end();
    },
  };
}

function buildEnv(options: StartOptions, port: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const file of options.envFiles) {
    if (!fs.existsSync(file)) continue;
    Object.assign(env, parseEnvFile(fs.readFileSync(file, "utf8")));
  }
  env.PORT = String(port);
  env.HOSTNAME = "127.0.0.1";
  env.CLARA_DESKTOP = "1";
  if (options.pluggyBroker) {
    env.CLARA_PLUGGY_BROKER = options.pluggyBroker.url;
    env.CLARA_PLUGGY_TOKEN = options.pluggyBroker.token;
  }
  if (options.databasePath && !env.DATABASE_PATH) env.DATABASE_PATH = options.databasePath;
  if (options.mode === "prod") {
    env.NODE_ENV = "production";
    env.ELECTRON_RUN_AS_NODE = "1";
  } else {
    delete env.ELECTRON_RUN_AS_NODE;
    env.NODE_ENV = "development";
  }
  return env;
}

function spawnServer(
  options: StartOptions,
  env: NodeJS.ProcessEnv,
  log: fs.WriteStream,
): ChildProcess {
  const detached = process.platform !== "win32";
  if (options.mode === "dev") {
    const nextBin = path.join(options.repoRoot, "node_modules", "next", "dist", "bin", "next");
    return pipe(
      spawn(
        options.nodeBinary,
        [nextBin, "dev", "--hostname", "127.0.0.1", "--port", env.PORT ?? "3210"],
        { cwd: options.repoRoot, env, detached, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
      ),
      log,
    );
  }
  if (!options.serverEntry) throw new Error("Servidor de produção ausente.");
  return pipe(
    spawn(options.electronBinary, [options.serverEntry], {
      cwd: path.dirname(options.serverEntry),
      env,
      detached,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }),
    log,
  );
}

function pipe(child: ChildProcess, log: fs.WriteStream): ChildProcess {
  const write = (chunk: Buffer) => {
    log.write(chunk);
    process.stdout.write(chunk);
  };
  child.stdout?.on("data", write);
  child.stderr?.on("data", write);
  child.on("error", (error) => {
    log.write(`${error.message}\n`);
  });
  return child;
}

async function waitUntilReady(url: string, child: ChildProcess, timeoutMs: number): Promise<void> {
  const started = Date.now();
  let exitCode: number | null = null;
  child.once("exit", (code) => {
    exitCode = code;
  });
  while (Date.now() - started < timeoutMs) {
    if (exitCode !== null) {
      throw new Error(`O servidor encerrou com código ${exitCode}.`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.status < 500) return;
    } catch {
      // Ainda subindo.
    }
    await delay(300);
  }
  throw new Error("Tempo esgotado ao abrir o servidor local.");
}

export async function stopChild(child: ChildProcess | null): Promise<void> {
  if (!child?.pid || child.exitCode !== null) return;
  const pid = child.pid;
  if (process.platform === "win32") {
    await new Promise<void>((resolve) => {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
      killer.on("exit", () => resolve());
      killer.on("error", () => resolve());
    });
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  await delay(800);
  if (child.exitCode === null) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}

async function findFreePort(preferred: number): Promise<number> {
  for (let port = preferred; port < preferred + 30; port += 1) {
    if (await canListen(port)) return port;
  }
  throw new Error("Nenhuma porta local livre para a Clara.");
}

function canListen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
