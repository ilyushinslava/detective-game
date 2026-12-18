import { defineConfig } from "@playwright/test";

const host = "127.0.0.1";
const frontendPort = 17317;
const backendPort = 17399;
const basePath = "/detective-game/";
const frontend = `http://${host}:${frontendPort}${basePath}`;
const backend = `http://${host}:${backendPort}`;

// Проверки готовности Playwright должны обращаться к серверам напрямую.
const noProxy = process.env.no_proxy || process.env.NO_PROXY || "";
if (noProxy !== "*") {
  const bypass = new Set(noProxy.split(",").map((value) => value.trim()).filter(Boolean));
  bypass.add(host);
  process.env.NO_PROXY = process.env.no_proxy = [...bypass].join(",");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.mjs",
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  timeout: 60_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: frontend,
    channel: process.env.E2E_CHROMIUM_CHANNEL,
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      name: "Game server",
      command: "npm run server:standalone",
      url: `${backend}/rooms`,
      env: { PORT: String(backendPort), STANDALONE_HOST: host, NODE_ENV: "development" },
      reuseExistingServer: false,
    },
    {
      name: "Vite",
      command: `npm run dev -- --config e2e/vite.config.mjs --host ${host} --port ${frontendPort} --strictPort`,
      url: frontend,
      env: {
        VITE_BASE_PATH: basePath,
        VITE_WS_GATEWAY: backend,
        VITE_SUPABASE_URL: "",
        VITE_SUPABASE_ANON_KEY: "",
      },
      reuseExistingServer: false,
    },
  ],
});
