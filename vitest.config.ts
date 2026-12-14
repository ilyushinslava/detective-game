import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

// Переиспользуем основную конфигурацию Vite (плагины, алиасы, define) и
// добавляем только настройки Vitest. Окружение по-прежнему задаётся
// прагмами `// @vitest-environment jsdom|node` в самих тестах.
export default defineConfig((configEnv) =>
  mergeConfig(
    typeof viteConfig === "function" ? viteConfig(configEnv) : viteConfig,
    defineConfig({
      test: {
        setupFiles: ["./src/test/setupJsdomMedia.ts"],
      },
    })
  )
);
