// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  formatPortError,
  formatStartupBanner,
  getLocalLanAddresses,
} from "../../../server-standalone.mjs";
import { buildPwaManifest, resolveBasePath } from "../../../vite.config.ts";

describe("PWA Manifest & Base Path Configuration", () => {
  it("корректно формирует start_url, scope и угольный фон #07080B для VITE_BASE_PATH='/' и '/detective-game/'", () => {
    expect(resolveBasePath(undefined)).toBe("/");
    expect(resolveBasePath("/")).toBe("/");
    expect(resolveBasePath("/detective-game/")).toBe("/detective-game/");
    expect(resolveBasePath("detective-game")).toBe("/detective-game/");

    const rootManifest = buildPwaManifest("/");
    expect(rootManifest.start_url).toBe("/");
    expect(rootManifest.scope).toBe("/");
    expect(rootManifest.theme_color).toBe("#07080B");
    expect(rootManifest.background_color).toBe("#07080B");
    expect(rootManifest.icons?.map((i) => i.src)).toEqual([
      "favicon.png",
      "apple-touch-icon.png",
      "apple-touch-icon.png",
    ]);

    const ghPagesManifest = buildPwaManifest("/detective-game/");
    expect(ghPagesManifest.start_url).toBe("/detective-game/");
    expect(ghPagesManifest.scope).toBe("/detective-game/");
    expect(ghPagesManifest.theme_color).toBe("#07080B");
    expect(ghPagesManifest.background_color).toBe("#07080B");
  });
});

describe("Standalone Server LAN & Startup UX", () => {
  it("предпочитает частный Wi-Fi, учитывает привязку и не предлагает VPN для ТВ", () => {
    const lanAddresses = getLocalLanAddresses({
      Ethernet: [{ family: 4, address: "192.168.0.5" }],
      "Wi-Fi": [{ family: 4, address: "10.0.0.8" }],
      OpenVPN: [{ family: 4, address: "192.168.2.1" }],
    });
    expect(lanAddresses[0].address).toBe("10.0.0.8");
    const banner = (host) => formatStartupBanner({ port: 2001, host, lanAddresses });
    expect(banner("0.0.0.0")).not.toContain("192.168.2.1");
    expect(banner("192.168.0.5")).not.toContain("10.0.0.8");
    expect(banner("127.0.0.1")).not.toContain("192.168.0.5");
  });

  it("сортирует реальные Wi-Fi/LAN IPv4 адреса выше виртуальных адаптеров и отсекает loopback/APIPA", () => {
    const fakeInterfaces = {
      "vEthernet (WSL)": [
        { address: "172.24.16.1", family: "IPv4", internal: false },
      ],
      "Loopback Pseudo-Interface 1": [
        { address: "127.0.0.1", family: "IPv4", internal: true },
      ],
      "Ethernet 2": [
        { address: "169.254.10.20", family: "IPv4", internal: false },
      ],
      "Беспроводная сеть (Wi-Fi)": [
        { address: "fe80::1", family: "IPv6", internal: false },
        { address: "192.168.1.45", family: "IPv4", internal: false },
      ],
    };

    const list = getLocalLanAddresses(fakeInterfaces);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({
      name: "Беспроводная сеть (Wi-Fi)",
      address: "192.168.1.45",
      isVirtual: false,
    });
    expect(list[1]).toMatchObject({
      name: "vEthernet (WSL)",
      address: "172.24.16.1",
      isVirtual: true,
    });
  });

  it("формирует понятный баннер запуска с адресом ПК и LAN-адресами для телефонов", () => {
    const banner = formatStartupBanner({
      port: 1999,
      host: undefined,
      hasDist: true,
      lanAddresses: [
        { name: "Wi-Fi", address: "192.168.0.15", isVirtual: false },
      ],
    });

    expect(banner).toContain("http://localhost:1999");
    expect(banner).toContain("http://192.168.0.15:1999");
    expect(banner).toContain("[Wi-Fi]");
  });

  it("возвращает понятную русскую подсказку при ошибке EADDRINUSE вместо сырого стектрейса", () => {
    const err = Object.assign(new Error("listen EADDRINUSE: address already in use :::1999"), {
      code: "EADDRINUSE",
    });
    const message = formatPortError(err, 1999);

    expect(message).toContain("порт 1999 уже занят");
    expect(message).toContain("http://localhost:1999");
    expect(message).toContain("Get-NetTCPConnection -LocalPort 1999");
  });
});
