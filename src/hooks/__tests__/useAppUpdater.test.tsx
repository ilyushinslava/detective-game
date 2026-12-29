// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Capacitor } from "@capacitor/core";
import { checkUpdate, APK_URL, isRemoteHostedApp, shouldCheckApkUpdate } from "../useAppUpdater";
import { AppUpdateModal } from "../../components/AppUpdateModal";
import release from "../../../public/downloads/version.json";

const install = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: vi.fn(() => true), getPlatform: () => "android" },
  registerPlugin: () => ({ install }),
}));
vi.mock("@capacitor/app", () => ({ App: { getInfo: async () => ({ build: "99" }) } }));
vi.mock("../../i18n/context", () => ({ useTranslation: () => ({ lang: "ru", t: { general: {} } }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState({}, "", "/");
});

function mockRelease(versionCode: unknown, apkUrl = APK_URL) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...release, versionCode, apkUrl })));
}

it.each([98, 99, 100, "100", 100.5])("compares installed build 99 with %s", async code => {
  mockRelease(code);
  const signal = new AbortController().signal;
  const result = await checkUpdate(signal);
  expect(result?.versionCode).toBe(code === 100 ? 100 : undefined);
  expect(fetch).toHaveBeenCalledWith(APK_URL.replace("prime-suspect-tv.apk", "version.json"),
    { cache: "no-store", signal });
});

it("ignores network failures", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  await expect(checkUpdate(new AbortController().signal)).resolves.toBeNull();
});

it("skips the web and rejects foreign APK URLs", async () => {
  mockRelease(100, "https://example.org/app.apk");
  vi.mocked(Capacitor.isNativePlatform).mockReturnValueOnce(false);
  expect(await checkUpdate(new AbortController().signal)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  expect(await checkUpdate(new AbortController().signal)).toBeNull();
});

it("focuses Update and supports the TV remote", async () => {
  expect(release.apkUrl).toBe(APK_URL);
  mockRelease(100);
  render(<AppUpdateModal />);
  const button = await screen.findByText("Обновить");
  await waitFor(() => expect(document.activeElement).toBe(button));
  fireEvent.keyDown(button, { key: "ArrowRight" });
  expect(document.activeElement).toBe(screen.getByText("Позже"));
  fireEvent.click(screen.getByText("Позже"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(install).not.toHaveBeenCalled();
});

it("hides Later button when update is mandatory", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ ...release, versionCode: 100, apkUrl: APK_URL, mandatory: true }))
  );
  render(<AppUpdateModal />);
  const updateBtn = await screen.findByText("Обновить");
  expect(updateBtn.className).toContain("outline-none");
  expect(screen.queryByText("Позже")).toBeNull();
});

it("skips APK update checks when loaded remotely from gh-pages unless explicitly forced", async () => {
  const ghPagesLocation = new URL("https://ilyushinslava.github.io/detective-game/");
  expect(isRemoteHostedApp(ghPagesLocation)).toBe(true);
  expect(isRemoteHostedApp(new URL("https://ilyushinslava.github.io/detective-game/index.html"))).toBe(true);
  expect(isRemoteHostedApp(new URL("https://localhost/"))).toBe(false);

  expect(shouldCheckApkUpdate(ghPagesLocation)).toBe(false);
  expect(shouldCheckApkUpdate(new URL("https://localhost/"))).toBe(true);
  expect(
    shouldCheckApkUpdate(new URL("https://ilyushinslava.github.io/detective-game/?forceApkUpdate=1"))
  ).toBe(true);

  vi.stubEnv("VITE_ENABLE_REMOTE_APK_UPDATER", "true");
  expect(shouldCheckApkUpdate(ghPagesLocation)).toBe(true);
  vi.unstubAllEnvs();

  const fetchMock = vi.fn(async () => Response.json({ ...release, versionCode: 100, apkUrl: APK_URL }));
  vi.stubGlobal("fetch", fetchMock);
  const originalLocation = window.location;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: ghPagesLocation,
  });
  try {
    expect(await checkUpdate(new AbortController().signal)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
  }
});
