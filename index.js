/**
 * Render-safe process supervisor for the Messenger bot.
 *
 * Run Goat.js directly (without an intermediate shell) and forward platform
 * shutdown signals so the bot can close its MQTT connection cleanly.
 */
const { spawn } = require("child_process");
const path = require("path");
const log = require("./logger/log.js");

let child = null;
let stopping = false;

function startProject() {
  if (stopping) return;

  child = spawn(process.execPath, [path.join(__dirname, "Goat.js")], {
    cwd: __dirname,
    env: process.env,
    stdio: "inherit",
    shell: false
  });

  child.once("error", (error) => {
    console.error("[SUPERVISOR] Failed to start Goat.js:", error);
  });

  child.once("close", (code, signal) => {
    child = null;

    if (stopping) {
      process.exit(0);
      return;
    }

    if (code === 2 && !signal) {
      log.info("SUPERVISOR", "Restarting Project...");
      setImmediate(startProject);
      return;
    }

    if (signal) {
      console.error(`[SUPERVISOR] Goat.js exited from signal ${signal}`);
      process.exit(1);
      return;
    }

    process.exit(code === null ? 1 : code);
  });
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;

  if (child && !child.killed) {
    console.log(`[SUPERVISOR] Forwarding ${signal} to Goat.js...`);
    child.kill(signal);
  } else {
    process.exit(0);
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

startProject();
