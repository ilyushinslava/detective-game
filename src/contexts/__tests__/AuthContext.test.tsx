// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import React from "react";
import {
  configureLocalProfileApi, getStoredLocalSessionToken, setStoredLocalSessionToken, setStoredLocalPlayerId,
} from "../../lib/localProfileApi";
import {
  AuthProvider,
  clearLocalAppData,
  removeLegacyRecoveryKeys,
  useAuth,
  loginToEmail,
  validateLogin,
  validatePassword,
} from "../AuthContext";

describe("Локальная приватность", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("удаляет старые ключи без сброса сессии", () => {
    localStorage.setItem("noir_recovery_key", "secret");
    localStorage.setItem("noir_recovery_key_login", "secret");
    localStorage.setItem("noir_local_session_token", "session");
    removeLegacyRecoveryKeys();
    expect(Object.keys(localStorage)).toEqual(["noir_local_session_token"]);
  });

  it.each([true, false])("проверяет все хранилища при сбросе, блокировка базы %s", async (blocked) => {
    for (const prefix of ["crime_city", "noir", "requiem", "prime_suspect", "tv", "ws"]) {
      localStorage.setItem(prefix + "_test", "data");
    }
    localStorage.setItem("other", "keep");
    sessionStorage.setItem("session", "data");
    const deleteDatabase = vi.fn((name: string) => {
      const request = new EventTarget() as IDBOpenDBRequest;
      queueMicrotask(() => {
        if (blocked && name === "requiem_game_db") request.onblocked?.call(request, new Event("blocked") as IDBVersionChangeEvent);
        else request.onsuccess?.call(request, new Event("success"));
      });
      return request;
    });
    vi.stubGlobal("indexedDB", { deleteDatabase });
    const remove = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: async () => ["workbox-precache-v2", "audio-sfx-cache", "other"], delete: remove });
    expect(await clearLocalAppData()).toBe(!blocked);
    expect(Object.keys(localStorage)).toEqual(["other"]);
    expect(sessionStorage.length).toBe(0);
    expect(deleteDatabase.mock.calls.flat()).toEqual(["requiem_game_db", "crime_city_match_recovery"]);
    expect(remove.mock.calls.flat()).toEqual(["workbox-precache-v2", "audio-sfx-cache"]);
  });
});

describe("AuthContext - Классическая система Логин/Пароль (без сбора Email)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("удаляет автономный аккаунт без API и очищает старые секреты", async () => {
    localStorage.setItem("crime_city_auth_user", JSON.stringify({ id: "local1", is_anonymous: false }));
    localStorage.setItem("noir_local_offline_accounts", JSON.stringify({
      agent: { id: "local1", password: "sha256:old", recoveryKey: "NOIR-OLD" },
    }));
    localStorage.setItem("crime_city_owned_profile:local1", "{}");
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {});
    expect(localStorage.getItem("noir_local_offline_accounts")).toBe('[{"id":"local1"}]');
    await act(async () => {
      expect((await result.current.deleteAccount()).success).toBe(true);
    });
    expect(result.current.user).toBeNull();
    for (const key of ["crime_city_auth_user", "noir_local_offline_accounts", "crime_city_owned_profile:local1"]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    unmount();
  });

  it("DATA-02: сохраняет сессию до подтверждения удаления при повторе", async () => {
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {});
    const fetchImpl = vi.fn().mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ ok: false, error: "Отказ" }, { status: 403 }))
      .mockResolvedValueOnce(Response.json({ ok: true }));
    configureLocalProfileApi({ enabled: true, baseUrl: "http://127.0.0.1:1999", fetchImpl });
    setStoredLocalSessionToken("retry-token");
    setStoredLocalPlayerId("retry-id");
    try {
      for (const success of [false, false, true]) {
        await act(async () => {
          const outcome = await result.current.deleteAccount();
          expect(outcome.success).toBe(success);
          if (!success) expect(outcome.error).toBeTruthy();
        });
        expect(getStoredLocalSessionToken()).toBe(success ? null : "retry-token");
      }
      expect(fetchImpl.mock.calls[2][1].headers.Authorization).toBe("Bearer retry-token");
    } finally {
      unmount();
      configureLocalProfileApi({ enabled: null, baseUrl: null, fetchImpl: null });
    }
  });

  describe("Утилиты валидации и преобразования в виртуальный Email", () => {
    it("loginToEmail: преобразует логин в виртуальный email @noir.local в нижнем регистре", () => {
      expect(loginToEmail("Agent_77")).toBe("agent_77@noir.local");
      expect(loginToEmail("  Sherlock  ")).toBe("sherlock@noir.local");
      expect(loginToEmail("CYBER_COP")).toBe("cyber_cop@noir.local");
    });

    it("validateLogin: запрещает кириллицу, пробелы и спецсимволы", () => {
      expect(validateLogin("Агент007")).toContain("кириллицу");
      expect(validateLogin("agent 77")).toContain("пробелы");
      expect(validateLogin("agent@77")).toContain("только латинские буквы");
      expect(validateLogin("ag")).toContain("от 3 до 20");
      expect(validateLogin("a".repeat(21))).toContain("от 3 до 20");
      expect(validateLogin("")).toContain("Введите логин");
    });

    it("validateLogin: разрешает валидные логины", () => {
      expect(validateLogin("agent_007")).toBeNull();
      expect(validateLogin("noirDetective")).toBeNull();
      expect(validateLogin("x123")).toBeNull();
    });

    it("validatePassword: требует не менее 6 символов", () => {
      expect(validatePassword("")).toContain("Введите пароль");
      expect(validatePassword("12345")).toContain("не менее 6 символов");
      expect(validatePassword("secret123")).toBeNull();
    });
  });

  describe("Хук useAuth и операции linkAccount / signIn", () => {
    it("linkAccount: валидирует данные и требует сервер для регистрации", async () => {
      const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
        <AuthProvider>{children}</AuthProvider>
      );

      const { result } = renderHook(() => useAuth(), { wrapper });

      // Попытка с невалидным логином
      let linkRes: any;
      await act(async () => {
        linkRes = await result.current.linkAccount("Шпион", "password123");
      });
      expect(linkRes.success).toBe(false);
      expect(linkRes.error).toBeDefined();

      // Без API регистрация недоступна
      await act(async () => {
        linkRes = await result.current.linkAccount("phantom_99", "secretPass");
      });
      expect(linkRes.success).toBe(false);
      expect(linkRes.error).toContain("подключение");
      expect(result.current.isAnonymous).toBe(true);
    });

    it("signIn: требует сервер для входа", async () => {
      const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
        <AuthProvider>{children}</AuthProvider>
      );

      const { result } = renderHook(() => useAuth(), { wrapper });

      let signInRes: any;
      await act(async () => {
        signInRes = await result.current.signIn("phantom_99", "secretPass");
      });

      expect(signInRes.success).toBe(false);
      expect(signInRes.error).toContain("подключение");
      expect(result.current.isAnonymous).toBe(true);
    });
  });
});
