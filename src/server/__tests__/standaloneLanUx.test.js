// @vitest-environment node
import { EventEmitter } from "node:events";
import { existsSync, statSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { vi, beforeEach, afterEach, describe, expect, it } from "vitest";
import { attachUpgradeHandler } from "../../../server/standalone/httpHelpers.mjs";
import { serveStatic } from "../../../server/standalone/staticRoutes.mjs";
import { isOriginAllowed } from "../cors";
import {
  formatPortError,
  formatStartupBanner,
  getLocalLanAddresses,
} from "../../../server-standalone.mjs";
import { buildPwaManifest, resolveBasePath } from "../../../vite.config.ts";

describe("WebSocket Upgrade", () => {
  it.each([
    ["/party/12345", "https://allowed.example", 101],
    ["/parties/main/12345", "http://localhost:1999", 101],
    ["/party/12345", undefined, 101],
    ["/party/12345", "https://blocked.example", 403],
    ["/party-other/12345", "https://allowed.example", 404],
  ])("%s с Origin %s → %i", (url, origin, status) => {
    const server = new EventEmitter();
    const socket = { write: vi.fn(), destroy: vi.fn() };
    const ws = {};
    const wss = { emit: vi.fn(), handleUpgrade: vi.fn((req, sock, head, done) => done(ws)) };
    attachUpgradeHandler(server, wss, {
      PORT: 1999, isOriginAllowed, resolveAllowedOrigins: () => ["https://allowed.example"],
    });
    const req = { url, headers: { host: "localhost:1999", ...(origin && { origin }) } };
    const head = Buffer.from([1]);
    server.emit("upgrade", req, socket, head);
    if (status === 101) {
      expect(wss.handleUpgrade).toHaveBeenCalledWith(req, socket, head, expect.any(Function));
      expect(wss.emit).toHaveBeenCalledWith("connection", ws, req);
      expect(socket.destroy).not.toHaveBeenCalled();
      expect(socket.write).not.toHaveBeenCalled();
    } else {
      expect(socket.write).toHaveBeenCalledWith(expect.stringContaining("HTTP/1.1 " + status + " "));
      expect(socket.destroy).toHaveBeenCalledOnce();
      expect(wss.handleUpgrade).not.toHaveBeenCalled();
      expect(wss.emit).not.toHaveBeenCalled();
    }
  });
});

// Виртуальная статика позволяет запускать тесты до сборки фронтенда.
vi.mock("node:fs", async (load) => {
  const fs = await load();
  return { ...fs, existsSync: vi.fn(fs.existsSync), statSync: vi.fn(fs.statSync), readFileSync: vi.fn(fs.readFileSync) };
});

describe("serveStatic", () => {
  const root = resolve("dist");
  const files = new Map([
    [resolve(root, "index.html"), Buffer.from("<main>Игра</main>")],
    [resolve(root, "assets/app.js"), Buffer.from("init()")],
  ]);
  beforeEach(() => {
    existsSync.mockImplementation(path => path === root || files.has(path));
    statSync.mockImplementation(path => ({ isFile: () => files.has(path), mtimeMs: 1 }));
    readFileSync.mockImplementation(path => files.get(path));
  });
  afterEach(() => {
    for (const fn of [existsSync, statSync, readFileSync]) fn.mockReset();
  });

  function request(path, method = "GET") {
    const res = { writeHead: vi.fn(), end: vi.fn() };
    serveStatic({ method, headers: {} }, res, new URL("/detective-game/" + path, "http://localhost"));
    return res;
  }

  it.each([
    ["..%2Fdist-private%2Fsecret.txt", 403],
    ["assets/%E0%A4%A", 400],
    ["assets/missing.js", 404],
  ])("%s → %i без чтения файла", (path, status) => {
    expect(request(path).writeHead).toHaveBeenCalledWith(status, expect.any(Object));
    expect(readFileSync).not.toHaveBeenCalled();
  });

  it("HEAD возвращает заголовки GET без тела", () => {
    const get = request("assets/app.js");
    const head = request("assets/app.js", "HEAD");
    expect(get.end).toHaveBeenCalledWith(files.get(resolve(root, "assets/app.js")));
    expect(head.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ "Content-Length": 6 }));
    expect(head.writeHead.mock.calls).toEqual(get.writeHead.mock.calls);
    expect(head.end).toHaveBeenCalledWith(undefined);
  });

  it("возвращает оболочку SPA для вложенного маршрута без расширения", () => {
    const res = request("room/12345");
    expect(res.writeHead).toHaveBeenCalledWith(200, expect.objectContaining({ "Content-Type": expect.stringContaining("text/html") }));
    expect(res.end).toHaveBeenCalledWith(files.get(resolve(root, "index.html")));
  });
});

describe("PWA Manifest & Base Path Configuration", () => {
  it("корректно формирует start_url, scope и угольный фон #07080B для VITE_BASE_PATH='/' и '/detective-game/'", () => {
    expect(resolveBasePath(undefined)).toBe("/");
    expect(resolveBasePath("/")).toBe("/");
    expect(resolveBasePath("/detective-game/")).toBe("/detective-game/");
    expect(resolveBasePath("detective-game")).toBe("/detective-game/");

    const rootManifest = buildPwaManifest("/");
    expect(rootManifest.start_url).toBe("/");
    expect(rootManifest.scope).toBe("/");
    expect(rootManifest.shortcuts?.[0].url).toBe("/?clientType=CONTROLLER");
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
    expect(ghPagesManifest.shortcuts?.[0].url).toBe("/detective-game/?clientType=CONTROLLER");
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
