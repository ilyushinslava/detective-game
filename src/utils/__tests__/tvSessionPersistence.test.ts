// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { isAndroidTvDevice } from "../isAndroidTvDevice";

describe("Автоматический вход в ТВ-режим", () => {
  it.each([
    ["android", "Mozilla/5.0 (Linux; Android 14; Redmi A3x Build/UP1A; wv) Chrome/130 Mobile Safari/537.36", false],
    ["android", "Mozilla/5.0 (Linux; Android 13; Pixel Tablet) Chrome/130 Safari/537.36", false],
    ["android", "Mozilla/5.0 (Linux; Android 11; SHIELD Android TV; wv) Chrome/130 Mobile Safari/537.36", true],
    ["android", "Mozilla/5.0 (Linux; Android 12; Leanback)", true],
    ["web", "Mozilla/5.0 (Linux; Android 10; BRAVIA 4K)", true],
    ["web", "Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0)", false],
  ] as const)("%s — %s", (platform, ua, expected) => {
    expect(isAndroidTvDevice(platform, ua)).toBe(expected);
  });
});
