import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

const host = "127.0.0.1";
const port = Number(process.env.ACCEPTANCE_PORT || 28799);
const baseURL = `http://${host}:${port}/`;
const tempDir = path.join(os.tmpdir(), `detective-e2e-acceptance-${process.pid}`);
const matchDbPath = path.join(tempDir, "results.sqlite");
const profileDbPath = path.join(tempDir, "dossier.sqlite");

const noProxy = process.env.no_proxy || process.env.NO_PROXY || "";
if (noProxy !== "*") {
  const bypass = new Set(noProxy.split(",").map((value) => value.trim()).filter(Boolean));
  bypass.add(host);
  process.env.NO_PROXY = process.env.no_proxy = [...bypass].join(",");
}

export default defineConfig({
  testDir: "./e2e/acceptance",
  testMatch: "**/*.acceptance.mjs",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  reporter: [["list"], ["html", { outputFolder: "playwright-report-acceptance", open: "never" }]],
  use: {
    baseURL,
    channel: process.env.E2E_CHROMIUM_CHANNEL,
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    name: "Standalone acceptance server",
    command: "node server-standalone.mjs",
    url: `http://${host}:${port}/health`,
    env: {
      PORT: String(port),
      STANDALONE_HOST: host,
      NODE_ENV: "development",
      MATCH_RESULTS_DB_PATH: matchDbPath,
      PROFILE_DB_PATH: profileDbPath,
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_ANON_KEY: "",
      SUPABASE_URL: "",
      SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
