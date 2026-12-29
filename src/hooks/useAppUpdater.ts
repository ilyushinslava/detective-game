import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";

export const APK_URL = "https://ilyushinslava.github.io/detective-game/downloads/prime-suspect-tv.apk";
const versionUrl = new URL("version.json", APK_URL).href;
const REMOTE_APP_ORIGIN = new URL(APK_URL).origin;
const REMOTE_APP_PATH_PREFIX = "/detective-game";

export function isRemoteHostedApp(
  locationObj: Pick<Location, "origin" | "pathname"> | null | undefined =
    typeof window !== "undefined" ? window.location : null
): boolean {
  if (!locationObj) return false;
  return (
    locationObj.origin === REMOTE_APP_ORIGIN &&
    (locationObj.pathname === REMOTE_APP_PATH_PREFIX ||
      locationObj.pathname.startsWith(`${REMOTE_APP_PATH_PREFIX}/`))
  );
}

function isRemoteApkUpdaterForced(
  locationObj: Pick<Location, "search"> | null | undefined =
    typeof window !== "undefined" ? window.location : null
): boolean {
  if (import.meta.env.VITE_ENABLE_REMOTE_APK_UPDATER === "true") return true;
  if (!locationObj?.search) return false;
  try {
    return new URLSearchParams(locationObj.search).get("forceApkUpdate") === "1";
  } catch {
    return false;
  }
}

export function shouldCheckApkUpdate(
  locationObj: Pick<Location, "origin" | "pathname" | "search"> | null | undefined =
    typeof window !== "undefined" ? window.location : null
): boolean {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return false;
  if (isRemoteHostedApp(locationObj) && !isRemoteApkUpdaterForced(locationObj)) return false;
  return true;
}

type Release = {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  changelog: { ru: string; en: string };
  mandatory: boolean;
};

const installer = registerPlugin<{
  install(options: { versionCode: number }): Promise<{ settings: boolean }>;
}>("TvUpdater");

export async function checkUpdate(signal: AbortSignal): Promise<Release | null> {
  try {
    if (!shouldCheckApkUpdate()) return null;
    const current = Number((await App.getInfo()).build);
    if (!Number.isSafeInteger(current) || current <= 0 || signal.aborted) return null;
    const response = await fetch(versionUrl, { cache: "no-store", signal });
    if (!response.ok) return null;
    const remote: Release = await response.json();
    if (Number.isSafeInteger(remote.versionCode) && remote.versionCode > current &&
        remote.apkUrl === APK_URL && typeof remote.versionName === "string" &&
        remote.versionName.length > 0 && remote.versionName.length <= 32 &&
        typeof remote.mandatory === "boolean" &&
        typeof remote.changelog?.ru === "string" && typeof remote.changelog?.en === "string" &&
        remote.changelog.ru.length <= 240 && remote.changelog.en.length <= 240) {
      return remote;
    }
  } catch {
    // Offline startup and unpublished releases are normal.
  }
  return null;
}

export function useAppUpdater() {
  const [release, setRelease] = useState<Release | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "permission" | "error">("idle");

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    void checkUpdate(controller.signal).then(result => {
      clearTimeout(timeout);
      if (!controller.signal.aborted) setRelease(result);
    });
    return () => {
      controller.abort();
      clearTimeout(timeout);
    };
  }, []);

  async function update() {
    if (!release || status === "loading") return;
    setStatus("loading");
    try {
      const result = await installer.install({ versionCode: release.versionCode });
      setStatus(result.settings ? "permission" : "idle");
    } catch {
      setStatus("error");
    }
  }

  return { release, status, update, dismiss: () => setRelease(null) };
}
