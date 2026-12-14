export function isAndroidTvDevice(platform: string, userAgent: string): boolean {
  const android = platform === "android" || /\bAndroid\b/i.test(userAgent);
  // Android WebView может указывать Mobile даже на телевизоре.
  const tvMarker = /\b(?:(?:Android|Google|Smart)[ _-]?TV|Leanback|BRAVIA|TV)\b/i;
  return android && (tvMarker.test(userAgent) || /;\s*AFT[A-Z0-9]+\b/.test(userAgent));
}
