import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ilyushinslava.primesuspect',
  appName: 'Под подозрением',
  webDir: 'android-shell',
  backgroundColor: '#09090B',
  server: {
    url: 'https://ilyushinslava.github.io/detective-game/?clientType=TV_DISPLAY',
    allowNavigation: ['ilyushinslava.github.io'],
    errorPath: 'offline.html'
  },
  plugins: {
    SystemBars: {
      // YaOS (com.yandex.webview) exposes non-numeric versionName prefix ("Chromium Version: 144..."),
      // which crashes Capacitor 8 SystemBars.getWebViewMajorVersion() via Integer.valueOf().
      // TV displays do not need system-bar inset handling.
      insetsHandling: 'disable'
    }
  }
};

export default config;
