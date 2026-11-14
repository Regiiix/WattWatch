import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const TARGET_URL = "http://localhost:3000/";
const SERVER_PORT = "3000";
const MAX_WAIT_MS = 25_000;

function checkServerReady() {
  return new Promise((resolve) => {
    const req = http.get(TARGET_URL, (res) => {
      res.resume();
      resolve(res.statusCode !== undefined && res.statusCode < 500);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForServer(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await checkServerReady()) {
      return true;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

function stopChildServer(child) {
  if (!child || child.killed || child.pid == null) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function main() {
  let serverChild = null;
  const alreadyRunning = await checkServerReady();

  if (!alreadyRunning) {
    const buildIdPath = path.resolve(process.cwd(), ".next", "BUILD_ID");
    if (!fs.existsSync(buildIdPath)) {
      console.error("[run-e2e] Next.js production build (.next/BUILD_ID) not found. Run `npm run build` before `npm run test:e2e`.");
      process.exit(1);
    }

    console.log("[run-e2e] Starting temporary Next.js server on port 3000...");
    const nextCli = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");
    serverChild = spawn(process.execPath, [nextCli, "start", "-p", SERVER_PORT], {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });

    serverChild.stderr?.on("data", (chunk) => {
      const msg = String(chunk).trim();
      if (msg) console.error(`[next-start] ${msg}`);
    });

    const ready = await waitForServer(MAX_WAIT_MS);
    if (!ready) {
      stopChildServer(serverChild);
      console.error(`[run-e2e] Timed out waiting ${MAX_WAIT_MS / 1000}s for http://localhost:${SERVER_PORT}/`);
      process.exit(1);
    }
  } else {
    console.log("[run-e2e] Detected running server on http://localhost:3000; running E2E suite directly.");
  }

  let exitCode = 1;
  try {
    const testResult = spawnSync(
      process.execPath,
      ["--experimental-strip-types", "tests/e2e.test.mjs"],
      { cwd: process.cwd(), stdio: "inherit" }
    );
    exitCode = testResult.status ?? 1;
  } finally {
    if (serverChild) {
      console.log("[run-e2e] Shutting down temporary Next.js server...");
      stopChildServer(serverChild);
    }
  }

  process.exit(exitCode);
}

main().catch((err) => {
  console.error("[run-e2e] Unexpected failure:", err);
  process.exit(1);
});
