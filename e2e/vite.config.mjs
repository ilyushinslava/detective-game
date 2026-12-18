import { defineConfig } from "vite";
import appConfig from "../vite.config.ts";

// Во время матча только сам сценарий должен перезагружать ТВ и телефоны.
export default defineConfig(async (env) => {
  const config = await appConfig(env);
  return { ...config, server: { ...config.server, watch: null, hmr: false } };
});
