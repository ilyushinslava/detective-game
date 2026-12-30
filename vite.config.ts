import fs from "node:fs";
import path from "node:path";
import { BRAND } from "./src/config/brand";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA, type ManifestOptions } from "vite-plugin-pwa";
import { createCspPlugin, gatewaySources } from "./src/config/cspPolicy.ts";

export function resolveBasePath(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.endsWith("/") ? withLeadingSlash : `${withLeadingSlash}/`;
}

export const PWA_ICON_SIZES = {
  favicon: "192x192",
  appleTouch: "512x512",
  maskable: "512x512",
} as const;

export function buildPwaManifest(rawBasePath?: string): Partial<ManifestOptions> {
  const resolvedBase = resolveBasePath(rawBasePath);
  return {
    id: resolvedBase,
    name: `${BRAND.title.ru} (${BRAND.title.en})`,
    short_name: BRAND.title.ru,
    description: "Тактическая детективная пошаговая стратегия (16+)",
    lang: "ru",
    categories: ["games", "strategy"],
    start_url: resolvedBase,
    scope: resolvedBase,
    theme_color: "#07080B",
    background_color: "#07080B",
    display: "standalone",
    orientation: "any",
    shortcuts: [
      { name: "Подключиться к ТВ", url: `${resolvedBase}?clientType=CONTROLLER` },
    ],
    icons: [
      {
        src: "favicon.png",
        sizes: PWA_ICON_SIZES.favicon,
        type: "image/png",
        purpose: "any",
      },
      {
        src: "apple-touch-icon.png",
        sizes: PWA_ICON_SIZES.appleTouch,
        type: "image/png",
        purpose: "any",
      },
      {
        src: "apple-touch-icon.png",
        sizes: PWA_ICON_SIZES.maskable,
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}

export function scanPublicAudioFiles(publicAudioDir = path.resolve(process.cwd(), "public/audio")): string[] {
  try {
    if (!fs.existsSync(publicAudioDir)) return [];
    return fs
      .readdirSync(publicAudioDir)
      .filter((name) => /\.(?:mp3|ogg)$/i.test(name))
      .sort();
  } catch {
    return [];
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const basePath = resolveBasePath(process.env.VITE_BASE_PATH || env.VITE_BASE_PATH);
  const availableAudioFiles = scanPublicAudioFiles();

  return {
  plugins: [
    react(),
    // Обе сборки пишут в dist. Лаунчер должен отличать LAN от GitHub Pages.
    mode === "standalone" && {
      name: "standalone-marker",
      apply: "build",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "standalone.txt", source: "standalone" });
      },
    },
    // SEC-ENV-01: CSP добавляется только в production-сборку (apply: "build"),
    // поэтому dev-сервер и HMR остаются без ограничений.
    createCspPlugin({ localApiUrl: env.VITE_LOCAL_API_URL, extraConnectSrc: [
      env.VITE_WS_GATEWAY || env.VITE_PARTYKIT_HOST,
      ...(env.VITE_WS_GATEWAYS || "").split(","),
    ].flatMap(value => gatewaySources(value)) }),
    VitePWA({
      registerType: "prompt",
      // Регистрация SW выполняется централизованно через useRegisterSW в PwaUpdateToast.tsx
      injectRegister: false,
      includeAssets: ["favicon.png", "apple-touch-icon.png"],
      manifestFilename: "manifest.webmanifest",
      manifest: buildPwaManifest(basePath),
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        // Активацией управляет PwaUpdateToast, чтобы не перезагрузить матч.
        skipWaiting: false,
        globPatterns: ["**/*.{js,css,html,ico,png,webp,svg,wav,woff2}"],
        globIgnores: ["**/og-image.png", "**/design-preview.html"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Исключаем серверные HTTP/WebSocket маршруты из перехвата SPA-навигацией
        navigateFallbackDenylist: [
          /^\/(?:detective-game\/)?api(?:\/|$)/,
          /^\/(?:detective-game\/)?parties(?:\/|$)/,
          /^\/(?:detective-game\/)?party(?:\/|$)/,
          /^\/(?:detective-game\/)?ws(?:\/|$)/,
          /^\/(?:detective-game\/)?health(?:\/|$)/,
          /^\/(?:detective-game\/)?rooms(?:\/|$)/,
        ],
        // Гарантируем прямой сетевой доступ (без кэша SW) к API профилей/матчей, комнатам, WS и /health
        runtimeCaching: [
          {
            urlPattern: /^https?:\/\/[^/]+\/(?:detective-game\/)?(?:api|parties|party|ws|health|rooms)(?:\/|$|\?)/,
            handler: "NetworkOnly",
          },
          {
            urlPattern: /\.(?:mp3|ogg)(?:\?.*)?$/i,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "audio-sfx-cache",
              expiration: {
                maxEntries: 64,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  base: basePath,
  define: {
    __BUILD_TIMESTAMP__: JSON.stringify(
      new Date().toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })
    ),
    __AVAILABLE_AUDIO_FILES__: JSON.stringify(availableAudioFiles),
  },
  build: {
    // Запас для старых Chromium WebView на ТВ, включая синтаксис до ?. и ??.
    target: ["es2020", "chrome79", "edge88", "firefox78", "safari14"],
    modulePreload: {
      resolveDependencies: (_filename, deps) => {
        return deps.filter(
          (dep) =>
            !dep.includes('vendor-qr-scanner') &&
            !dep.includes('RulesModal') &&
            !dep.includes('TutorialScreen') &&
            !dep.includes('DuelScreen')
        );
      },
    },
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/scheduler')
          ) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/@supabase')) {
            return 'vendor-supabase';
          }
          if (id.includes('node_modules/framer-motion')) {
            return 'vendor-ui';
          }
          if (id.includes('node_modules/@capacitor')) {
            return 'vendor-network';
          }
          if (id.includes('node_modules/html5-qrcode')) {
            return 'vendor-qr-scanner';
          }
          // Keep the lazy TV and controller entries independent. Rollup extracts shared modules.
          // TV-only helpers follow their lazy entry instead of loading with every board.
          if (id.endsWith('/src/utils/tvControllerJoinUrl.ts')) return undefined;
          if (id.includes('src/components/ui/Icons') || id.includes('src/components/ui/ActionIcons')) {
            return 'icons';
          }
          if (
            id.includes('src/components/CharacterCard') ||
            id.includes('src/components/CaseChronicle') ||
            id.includes('src/components/board/ShiftTrailCell') ||
            id.includes('src/hooks/useWakeLock') ||
            id.includes('src/constants/') ||
            id.includes('src/utils/')
          ) {
            return 'game-core';
          }
        },
      },
    },
  },
};
});
