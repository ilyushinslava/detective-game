import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ilyushinslava.primesuspect',
  appName: 'Under Inquiry',
  webDir: 'android-shell',
  server: {
    url: 'https://ilyushinslava.github.io/detective-game/?clientType=TV_DISPLAY',
    allowNavigation: ['ilyushinslava.github.io'],
    errorPath: 'offline.html'
  }
};

export default config;
