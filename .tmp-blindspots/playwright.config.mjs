import {defineConfig} from "@playwright/test";
const host = "127.0.0.1";
const site = "http://" + host + ":17317";
const backend = "http://" + host + ":17399";
process.env.NO_PROXY = process.env.no_proxy = host;
const usePartyKit = process.env.BLINDSPOTS_PARTYKIT !== "0";
export default defineConfig({
  testDir: ".",
  testMatch: "audit.e2e.mjs",
  outputDir: "./results",
  workers: 1,
  timeout: 85000,
  use: { baseURL: site, channel: "msedge", serviceWorkers: "block", reducedMotion: "reduce", actionTimeout: 7000 },
  webServer: [
    {command: usePartyKit ? "npm run party:dev -- --port 17399" : "npm run server:standalone", cwd: "..", port: 17399,
      env: {PORT: "17399", STANDALONE_HOST: host, WRANGLER_SEND_METRICS: "false"}},
    {command: "npm run dev -- --host 127.0.0.1 --port 17317 --strictPort", cwd: "..", url: site,
      env: {VITE_WS_GATEWAY: backend, VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: ""}},
  ],
});
