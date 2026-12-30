// SEC-ENV-01: формирование CSP и вставка meta-тега только в production-сборку.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  CSP_META_HTTP_EQUIV,
  buildCspMetaTag,
  buildCspPolicy,
  createCspPlugin,
  gatewaySources,
} from "../cspPolicy";

function getDirective(policy: string, name: string): string {
  const match = policy.match(new RegExp(`(?:^|;)\\s*${name}\\s+([^;]+);`));
  return match ? match[1].trim() : "";
}

describe("SEC-ENV-01: CSP policy", () => {
  it("allows only the configured HTTP API origin", () => {
    const api = "https://api.example.org:8443";
    const sources = (localApiUrl: string) => getDirective(buildCspPolicy({ localApiUrl }), "connect-src");
    expect(sources(api + "/v1?x=y")).toBe(sources("") + " " + api);
    for (const invalid of ["javascript:alert(1)", "/api", "https://*.example.org"]) {
      expect(sources(invalid)).toBe(sources(""));
    }
  });

  const policy = buildCspPolicy();

  it("содержит обязательные директивы", () => {
    expect(getDirective(policy, "default-src")).toBe("'self'");
    expect(getDirective(policy, "script-src")).toBe("'self' https://telegram.org/js/telegram-web-app.js");
    expect(getDirective(policy, "img-src")).toContain("data:");
    expect(getDirective(policy, "img-src")).toContain("blob:");
    expect(getDirective(policy, "font-src")).toContain("data:");
    expect(getDirective(policy, "media-src")).toContain("'self'");
    expect(getDirective(policy, "object-src")).toBe("'none'");
    expect(getDirective(policy, "base-uri")).toBe("'self'");
    expect(getDirective(policy, "form-action")).toBe("'self'");
  });

  it("style-src разрешает инлайн-стили Tailwind/Framer Motion", () => {
    expect(getDirective(policy, "style-src")).toContain("'unsafe-inline'");
  });

  it("connect-src покрывает Supabase и fallback-шлюз", () => {
    const connectSrc = getDirective(policy, "connect-src");
    expect(connectSrc).toContain("'self'");
    expect(connectSrc).toContain("https://ilyushinslava.github.io/detective-game/downloads/version.json");
    expect(connectSrc).toContain("https://*.supabase.co");
    expect(connectSrc).toContain("wss://*.supabase.co");
    expect(gatewaySources("game.example.com")).toEqual(["https://game.example.com", "wss://game.example.com"]);
    expect(gatewaySources("192.168.1.50:1999")).toEqual(["http://192.168.1.50:1999", "ws://192.168.1.50:1999"]);
    expect(gatewaySources("same-origin")).toEqual([]);
    expect(connectSrc).toContain("https://detective-game-server.ilyushinslava.workers.dev");
    expect(connectSrc).toContain("wss://detective-game-server.ilyushinslava.workers.dev");
  });

  it("не содержит опасных script-разрешений", () => {
    expect(policy).not.toContain("'unsafe-eval'");
    expect(getDirective(policy, "script-src")).not.toContain("'unsafe-inline'");
    expect(getDirective(policy, "script-src")).not.toContain("*");
  });

  it("не включает frame-ancestors (в meta-теге не работает)", () => {
    expect(policy).not.toContain("frame-ancestors");
  });

  it("не содержит Google Fonts CDN в style-src и font-src (утечка IP устранена)", () => {
    expect(policy).not.toContain("fonts.googleapis.com");
    expect(policy).not.toContain("fonts.gstatic.com");
    expect(getDirective(policy, "style-src")).toBe("'self' 'unsafe-inline'");
    expect(getDirective(policy, "font-src")).toBe("'self' data:");
  });

  it("добавляет дополнительные connect-src из конфигурации", () => {
    const custom = buildCspPolicy({ extraConnectSrc: ["wss://custom.example"] });
    expect(getDirective(custom, "connect-src")).toContain("wss://custom.example");
  });

  it("buildCspMetaTag формирует корректный meta-тег", () => {
    const tag = buildCspMetaTag();
    expect(tag).toContain(`http-equiv="${CSP_META_HTTP_EQUIV}"`);
    expect(tag).toContain(buildCspPolicy());
  });
});

describe("SEC-ENV-01: Vite CSP plugin", () => {
  it("разрешает только встроенную диагностику ТВ с учётом CRLF", () => {
    const html = readFileSync("index.html", "utf8").replace(/\r?\n/g, "\r\n");
    const result = createCspPlugin().transformIndexHtml(html + "<script>other()</script>");
    const script = result.split('<script id="tv-diagnostics">')[1].split("</script>")[0];
    const hash = createHash("sha256").update(script.replace(/\r\n/g, "\n")).digest("base64");
    expect(getDirective(result, "script-src")).toBe(`'self' 'sha256-${hash}' https://telegram.org/js/telegram-web-app.js`);
    expect(result.indexOf(CSP_META_HTTP_EQUIV)).toBeLessThan(result.indexOf("<script"));
  });

  it("применяется только на сборке (apply: build)", () => {
    expect(createCspPlugin().apply).toBe("build");
  });

  it("вставляет meta-CSP в head", () => {
    const plugin = createCspPlugin();
    const html = "<!doctype html><html><head><meta charset=\"UTF-8\" /></head><body></body></html>";
    const result = plugin.transformIndexHtml(html);

    expect(result).toContain(`http-equiv="${CSP_META_HTTP_EQUIV}"`);
    expect(result).toContain(buildCspPolicy());
    expect(result.indexOf(CSP_META_HTTP_EQUIV)).toBeLessThan(result.indexOf("<body"));
  });

  it("идемпотентен: не дублирует meta-тег", () => {
    const plugin = createCspPlugin();
    const html = "<html><head></head><body></body></html>";
    const once = plugin.transformIndexHtml(html);
    const twice = plugin.transformIndexHtml(once);

    const occurrences = twice.match(/http-equiv="Content-Security-Policy"/g) ?? [];
    expect(occurrences).toHaveLength(1);
  });

  it("не меняет HTML без <head> (не падает)", () => {
    const plugin = createCspPlugin();
    const html = "<div id=\"root\"></div>";
    expect(plugin.transformIndexHtml(html)).toBe(html);
  });
});
