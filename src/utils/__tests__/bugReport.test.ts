// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import {
  MAX_ERROR_BUFFER_SIZE,
  MAX_WS_CLOSE_BUFFER_SIZE,
  initBugReportBuffer,
  getRecentBugReportErrors,
  recordWsCloseEvent,
  getRecentWsCloseEvents,
  buildBugReportText,
  sanitizeUrlForReport,
  sanitizeSecretText,
  copyTextToClipboard,
  resetBugReportBufferForTests,
} from "../bugReport";
import { DebugOverlay, isDebugOverlayEnabled } from "../../components/ui/DebugOverlay";

describe("bugReport utility", () => {
  it.each(["hostToken", "host_token", "sessionToken", "X-Match-Recovery-Key", "recovery-key"])(
    "redacts %s", key => expect(sanitizeSecretText(key + ": privateValue")).not.toContain("privateValue")
  );
  beforeEach(() => {
    resetBugReportBufferForTests();
    document.documentElement.classList.remove("tv-lite");
    window.history.replaceState({}, "", "/detective-game/");
    localStorage.clear();
  });

  afterEach(() => {
    resetBugReportBufferForTests();
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps only three sanitized frames and the build identifier", () => {
    initBugReportBuffer();
    const error = new Error("broken");
    error.stack = "Error: broken\n at first (https://host/app.js?code=private:1:2)\n at local_tok_sensitive\n at third\n at fourth";
    window.onerror?.("broken", "", 0, 0, error);
    const report = buildBugReportText();
    expect(report).toContain("Commit:");
    expect(report).toContain("first");
    expect(report).toContain("third");
    expect(report).not.toMatch(/fourth|private|sensitive/);
    expect(getRecentBugReportErrors()[0].frames).toHaveLength(3);
  });

  it("ограничивает кольцевой буфер 10 записями и сохраняет последние ошибки", () => {
    const baseConsoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    initBugReportBuffer();
    // Повторная инициализация не должна дублировать перехват
    initBugReportBuffer();

    for (let i = 1; i <= 14; i++) {
      console.error(`Error #${i}`);
    }

    const errors = getRecentBugReportErrors();
    expect(errors).toHaveLength(MAX_ERROR_BUFFER_SIZE);
    expect(errors[0].message).toBe("Error #5");
    expect(errors[9].message).toBe("Error #14");
    expect(baseConsoleError).toHaveBeenCalledTimes(14);
  });

  it("перехватывает window.onerror и window.onunhandledrejection", () => {
    initBugReportBuffer();

    if (typeof window.onerror === "function") {
      window.onerror("Script failure", "https://example.com/app.js?token=secret123", 42, 7, new Error("Boom"));
    }
    if (typeof window.onunhandledrejection === "function") {
      const fakeEvent = { reason: new Error("Async rejection") } as PromiseRejectionEvent;
      window.onunhandledrejection.call(window, fakeEvent);
    }

    const errors = getRecentBugReportErrors();
    expect(errors).toHaveLength(2);
    expect(errors[0].source).toBe("onerror");
    expect(errors[0].message).toContain("Error: Boom");
    expect(errors[0].message).not.toContain("secret123");
    expect(errors[1].source).toBe("unhandledrejection");
    expect(errors[1].message).toContain("Error: Async rejection");
  });

  it("не включает секреты, токены, пароли, резервные ключи и localStorage в отчёт", () => {
    localStorage.setItem("authToken", "SUPER_SECRET_LOCAL_TOKEN_999");
    localStorage.setItem("recovery_key", "INQR-ABCD-EFGH-IJKL");
    window.history.replaceState(
      {},
      "",
      "/detective-game/?room=12345&authToken=SECRET_QS_TOKEN&token=TOK123&password=MYPASS&debug=1#access_token=HASH_SECRET"
    );

    vi.spyOn(console, "error").mockImplementation(() => {});
    initBugReportBuffer();

    console.error(
      "Auth failed: Bearer my.secret.bearer.token jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.abcdefghijklmno recoveryKey=INQR-1111-2222-3333 password=topsecret authToken=xyz987"
    );

    document.documentElement.classList.add("tv-lite");
    const report = buildBugReportText({
      screen: "TV_LOBBY",
      phase: "LOBBY",
      roomId: "12345",
    });

    expect(report).toContain("TV-Lite: on");
    expect(report).toContain("Screen: TV_LOBBY");
    expect(report).toContain("Phase: LOBBY");
    expect(report).toContain("RoomId: 12345");
    expect(report).toContain("room=12345");
    expect(report).toContain("debug=1");

    expect(report).not.toContain("SUPER_SECRET_LOCAL_TOKEN_999");
    expect(report).not.toContain("INQR-ABCD-EFGH-IJKL");
    expect(report).not.toContain("SECRET_QS_TOKEN");
    expect(report).not.toContain("TOK123");
    expect(report).not.toContain("MYPASS");
    expect(report).not.toContain("HASH_SECRET");
    expect(report).not.toContain("my.secret.bearer.token");
    expect(report).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(report).not.toContain("INQR-1111-2222-3333");
    expect(report).not.toContain("topsecret");
    expect(report).not.toContain("xyz987");
  });

  it("санитизирует URL и строки с чувствительными данными", () => {
    const cleanUrl = sanitizeUrlForReport(
      "https://game.example/detective-game/?mode=LINE_UP&access_token=abc&api_key=def#refresh_token=ghi"
    );
    expect(cleanUrl).toBe("https://game.example/detective-game/?mode=LINE_UP");

    const cleanText = sanitizeSecretText("key INQR-9999-AAAA-BBBB token=secret_val bare local_tok_AbCdEf_12345-xyz");
    expect(cleanText).not.toContain("INQR-9999-AAAA-BBBB");
    expect(cleanText).not.toContain("secret_val");
    expect(cleanText).not.toContain("local_tok_AbCdEf_12345-xyz");
    expect(cleanText).toContain("[REDACTED_TOKEN]");
  });

  it("включает в отчёт последние коды закрытия WS и gatewayPings без утечки токенов", () => {
    for (let i = 0; i < MAX_WS_CLOSE_BUFFER_SIZE + 2; i++) {
      recordWsCloseEvent(4000 + i, `close_${i} local_tok_secretValue_${i}`);
    }

    const closes = getRecentWsCloseEvents();
    expect(closes).toHaveLength(MAX_WS_CLOSE_BUFFER_SIZE);
    expect(closes[0].code).toBe(4002);
    expect(closes[MAX_WS_CLOSE_BUFFER_SIZE - 1].code).toBe(4006);
    expect(closes[0].reason).not.toContain("local_tok_secretValue");
    expect(closes[0].reason).toContain("[REDACTED_TOKEN]");

    const report = buildBugReportText();
    expect(report).toContain("GatewayPings:");
    expect(report).toContain("WS Closes:");
    expect(report).toContain("4006");
    expect(report).not.toContain("local_tok_secretValue");
  });

  it("копирует текст через navigator.clipboard или fallback document.execCommand", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    await expect(copyTextToClipboard("hello")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");

    // Fallback на execCommand при ошибке clipboard API
    writeText.mockRejectedValueOnce(new Error("denied"));
    const execSpy = vi.fn().mockReturnValue(true);
    (document as unknown as { execCommand: (cmd: string) => boolean }).execCommand = execSpy;

    await expect(copyTextToClipboard("fallback text")).resolves.toBe(true);
    expect(execSpy).toHaveBeenCalledWith("copy");

    // Если оба недоступны — возвращает false
    writeText.mockRejectedValueOnce(new Error("denied"));
    execSpy.mockReturnValueOnce(false);
    await expect(copyTextToClipboard("fail text")).resolves.toBe(false);
  });
});

describe("DebugOverlay", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/detective-game/");
  });

  afterEach(() => {
    cleanup();
  });

  it("активируется только при ?debug=1", () => {
    expect(isDebugOverlayEnabled()).toBe(false);

    window.history.replaceState({}, "", "/detective-game/?debug=1");
    expect(isDebugOverlayEnabled()).toBe(true);

    window.history.replaceState({}, "", "/detective-game/?debug=0");
    expect(isDebugOverlayEnabled()).toBe(false);
  });

  it("copies a sanitized report with the current screen", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      render(React.createElement(DebugOverlay, { screen: "LOBBY", roomId: "local_tok_hidden" }));
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
      await screen.findByText("Copied");
      expect(writeText.mock.calls[0][0]).toContain("Screen: LOBBY");
      expect(writeText.mock.calls[0][0]).not.toContain("local_tok_hidden");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("рендерит статус и сворачивается/разворачивается по кнопке", () => {
    render(React.createElement(DebugOverlay, { screen: "LOBBY", phase: "IDLE", roomId: "77777" }));

    expect(screen.getByTestId("debug-overlay")).toBeDefined();
    expect(screen.getByText(/WS .*close .*errors/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Copy" })).toBeDefined();
    expect(screen.getByText("LOBBY")).toBeDefined();
    expect(screen.getByText("77777")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Свернуть дебаг-панель" }));
    expect(screen.queryByText("77777")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Развернуть дебаг-панель" }));
    expect(screen.getByText("77777")).toBeDefined();
  });
});
