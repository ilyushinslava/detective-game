// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import React from "react";
import { safeLocalStorage, safeSessionStorage } from "../../utils/storage";
import { partyService } from "../../utils/partyPeer";

const mockSupabaseState = vi.hoisted(() => ({
  configured: false,
  session: null as { access_token: string; user: { id: string; is_anonymous?: boolean } } | null,
  rpc: vi.fn<(...args: any[]) => Promise<{ error: any }>>(async () => ({ error: null })),
  signOut: vi.fn(async () => ({ error: null })),
}));

vi.mock("../../lib/supabase", async () => {
  const actual = await vi.importActual<typeof import("../../lib/supabase")>("../../lib/supabase");
  return {
    ...actual,
    get isSupabaseConfigured() {
      return mockSupabaseState.configured;
    },
    supabase: {
      ...actual.supabase,
      rpc: (...args: any[]) => mockSupabaseState.rpc(...args),
      auth: {
        ...actual.supabase.auth,
        getSession: vi.fn(async () => ({
          data: { session: mockSupabaseState.session },
          error: null,
        })),
        signOut: (...args: any[]) => mockSupabaseState.signOut(...args),
        onAuthStateChange: vi.fn(() => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        })),
      },
    },
  };
});
import {
  configureLocalProfileApi, getStoredLocalSessionToken, setStoredLocalSessionToken, setStoredLocalPlayerId,
  localProfileApi, resolveLocalApiBaseUrl,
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

  it("clears fallback credentials when browser storage is disabled", async () => {
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("sessionStorage", undefined);
    try {
      safeLocalStorage.setItem("noir_local_session_token", "local_tok_test");
      safeSessionStorage.setItem("mp_session", "secret");
      await clearLocalAppData();
      expect(getStoredLocalSessionToken()).toBeNull();
      expect(safeSessionStorage.getItem("mp_session")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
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
    mockSupabaseState.configured = false;
    mockSupabaseState.session = null;
    mockSupabaseState.rpc.mockReset().mockResolvedValue({ error: null });
    mockSupabaseState.signOut.mockReset().mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    configureLocalProfileApi({ enabled: null, baseUrl: null, fetchImpl: null });
  });

  it("ignores invalid ids and resets a restored session on external logout", async () => {
    configureLocalProfileApi({ enabled: false });
    localStorage.setItem("noir_local_session_token", "local_tok_test");
    localStorage.setItem("crime_city_auth_user", JSON.stringify({ id: 123 }));
    const invalid = renderHook(() => useAuth(), { wrapper: AuthProvider });
    expect(invalid.result.current.user).toBeNull();
    expect(invalid.result.current.session).toBeNull();
    invalid.unmount();
    localStorage.setItem("crime_city_auth_user", JSON.stringify({ id: "agent" }));
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    expect(result.current.session?.user.id).toBe("agent");
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "crime_city_auth_user", newValue: null }));
    });
    expect(result.current.user).toBeNull();
    expect(result.current.session).toBeNull();
    unmount();
  });

  it.each(["clientType=TV_DISPLAY", "role=tv_display"])("пропускает профиль экрана %s", async query => {
    vi.stubGlobal("location", new URL("https://ilyushinslava.github.io/detective-game/?room=12345&" + query));
    const fetchImpl = vi.fn(async () => { throw new TypeError("offline"); });
    configureLocalProfileApi({ enabled: true, baseUrl: "http://127.0.0.1:1999", fetchImpl });
    expect(await localProfileApi.initProfile()).toEqual({ reachable: false, data: null });
    expect(fetchImpl).not.toHaveBeenCalled();
    vi.stubGlobal("location", new URL("https://ilyushinslava.github.io/?clientType=CONTROLLER"));
    await localProfileApi.initProfile();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("отправляет регистрацию на HTTPS-шлюз Amvera и учитывает явный адрес API", async () => {
    const host = "detective-ilyushinslava.mia0.amvera.tech";
    vi.stubEnv("VITE_WS_GATEWAY", `https://${host}`);
    vi.stubEnv("VITE_LOCAL_API_URL", "");
    const endpoint = vi.spyOn(partyService, "resolveEndpoints")
      .mockReturnValue({ host, httpProtocol: "https:", wsProtocol: "wss:" });
    const fetchImpl = vi.fn(async () => Response.json({
      ok: true, sessionToken: "token", user: { id: "agent77", is_anonymous: false }, profile: { id: "agent77" },
    }));
    configureLocalProfileApi({ enabled: true, fetchImpl });
    expect(resolveLocalApiBaseUrl()).toBe(`https://${host}`);
    const result = await localProfileApi.registerAccount({ login: "agent77", password: "example" });
    expect(result.data.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledWith(`https://${host}/api/profile/register`, expect.objectContaining({ method: "POST" }));
    endpoint.mockReturnValue({ host: `${host}.example.org`, httpProtocol: "https:", wsProtocol: "wss:" });
    expect(resolveLocalApiBaseUrl()).toBeNull();
    vi.stubEnv("VITE_LOCAL_API_URL", "https://profiles.example.org/");
    expect(resolveLocalApiBaseUrl()).toBe("https://profiles.example.org");
  });

  it("при перезапуске офлайн сохраняет аккаунт, выход очищает только авторизацию", async () => {
    localStorage.setItem("crime_city_auth_user", JSON.stringify({ id: "agent77", is_anonymous: false }));
    localStorage.setItem("crime_city_lang", "en");
    setStoredLocalSessionToken("saved");
    const fetchImpl = vi.fn(async () => { throw new TypeError("offline"); });
    configureLocalProfileApi({ enabled: true, baseUrl: "https://detective-game.fly.dev", fetchImpl });
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {});
    expect(result.current.session?.access_token).toBe("saved");
    expect(result.current.isAnonymous).toBe(false);
    await act(async () => result.current.signOut());
    expect(fetchImpl).toHaveBeenCalledWith("https://detective-game.fly.dev/api/profile/logout",
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer saved" }) }));
    expect(getStoredLocalSessionToken()).toBeNull();
    expect(localStorage.getItem("crime_city_auth_user")).toBeNull();
    expect(localStorage.getItem("crime_city_lang")).toBe("en");
    unmount();
  });

  it("поздняя инициализация гостя не перезаписывает вход", async () => {
    let finish!: (response: Response) => void;
    const init = new Promise<Response>(resolve => { finish = resolve; });
    configureLocalProfileApi({ enabled: true, baseUrl: "http://127.0.0.1:1999",
      fetchImpl: async url => String(url).endsWith("/init") ? init : Response.json({
        ok: true, user: { id: "agent77", is_anonymous: false }, profile: { id: "agent77" }, sessionToken: "new",
      }) });
    const pending = localProfileApi.initProfile();
    await localProfileApi.loginAccount({ login: "agent77", password: "example" });
    finish(Response.json({ ok: true, sessionToken: "guest" }));
    expect((await pending).data).toBeNull();
    expect(getStoredLocalSessionToken()).toBe("new");
  });

  it("при HTTP 503 оставляет гостя на устройстве и объясняет сбой на английском", async () => {
    localStorage.setItem("crime_city_lang", "en");
    configureLocalProfileApi({
      enabled: true, baseUrl: "http://127.0.0.1:1999",
      fetchImpl: async () => Response.json({ ok: false, error: "Unavailable" }, { status: 503 }),
    });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {
      const response = await result.current.signIn("agent77", "example");
      expect(response.error).toBe("Unable to connect right now. You can continue as a guest");
    });
    expect(result.current.storageMode).toBe("local_device");
  });

  it("удаляет автономный аккаунт без API и очищает старые секреты", async () => {
    configureLocalProfileApi({ enabled: false });
    localStorage.setItem("crime_city_auth_user", JSON.stringify({ id: "local1", is_anonymous: false }));
    localStorage.setItem("noir_local_offline_accounts", JSON.stringify({
      agent: { id: "local1", password: "sha256:old", recoveryKey: "NOIR-OLD" },
    }));
    localStorage.setItem("crime_city_owned_profile:local1", "{}");
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await act(async () => {});
    expect(localStorage.getItem("noir_local_offline_accounts")).toBe('[{"id":"local1"}]');
    await act(async () => {
      const response = await result.current.deleteAccount();
      expect(response.success, response.error).toBe(true);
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
      expect(validateLogin("")).toContain("Введите позывной");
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
      expect(linkRes.error).toBe("Сейчас не удаётся подключиться. Можно продолжить как гость");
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
      expect(signInRes.error).toBe("Сейчас не удаётся подключиться. Можно продолжить как гость");
      expect(result.current.isAnonymous).toBe(true);
    });
  });

  describe("deleteAccount: ветки RPC, data?.ok и clearLocalAppData", () => {
    it("возвращает ошибку при сбое Supabase RPC delete_user_account и не очищает локальные данные", async () => {
      mockSupabaseState.configured = true;
      mockSupabaseState.session = {
        access_token: "cloud-token",
        user: { id: "cloud-user-1", is_anonymous: false },
      };
      mockSupabaseState.rpc.mockResolvedValueOnce({ error: new Error("rpc_delete_failed") });
      localStorage.setItem("crime_city_profile_cache", "keep-me");
      sessionStorage.setItem("temp_flag", "1");

      const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
      await act(async () => {});

      let outcome: any;
      await act(async () => {
        outcome = await result.current.deleteAccount();
      });

      expect(mockSupabaseState.rpc).toHaveBeenCalledWith("delete_user_account");
      expect(mockSupabaseState.signOut).not.toHaveBeenCalled();
      expect(outcome.success).toBe(false);
      expect(outcome.error).toBeTruthy();
      expect(result.current.user?.id).toBe("cloud-user-1");
      expect(localStorage.getItem("crime_city_profile_cache")).toBe("keep-me");
      expect(sessionStorage.getItem("temp_flag")).toBe("1");
      unmount();
    });

    it("отклоняет удаление при data?.ok !== true и сохраняет локальное состояние", async () => {
      localStorage.setItem("crime_city_auth_user", JSON.stringify({ id: "local-keep", is_anonymous: false }));
      localStorage.setItem("noir_settings", "keep");
      setStoredLocalSessionToken("keep-token");

      const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
      await act(async () => {});

      const fetchImpl = vi.fn().mockResolvedValueOnce(
        Response.json({ ok: false, error: "Удаление отклонено" }, { status: 200 }),
      );
      configureLocalProfileApi({ enabled: true, baseUrl: "http://127.0.0.1:1999", fetchImpl });

      let outcome: any;
      await act(async () => {
        outcome = await result.current.deleteAccount();
      });

      expect(outcome.success).toBe(false);
      expect(outcome.error).toContain("Удаление отклонено");
      expect(localStorage.getItem("noir_settings")).toBe("keep");
      expect(getStoredLocalSessionToken()).toBe("keep-token");
      unmount();
    });

    it("при успешном Supabase RPC вызывает signOut и clearLocalAppData()", async () => {
      mockSupabaseState.configured = true;
      mockSupabaseState.session = {
        access_token: "cloud-token",
        user: { id: "cloud-user-2", is_anonymous: false },
      };
      localStorage.setItem("crime_city_saved", "wipe");
      localStorage.setItem("noir_cache", "wipe");
      localStorage.setItem("unrelated_key", "preserve");
      sessionStorage.setItem("session_key", "wipe");

      const deleteDatabase = vi.fn(() => {
        const request = new EventTarget() as IDBOpenDBRequest;
        queueMicrotask(() => request.onsuccess?.call(request, new Event("success")));
        return request;
      });
      vi.stubGlobal("indexedDB", { deleteDatabase });
      const cacheDelete = vi.fn(async () => true);
      vi.stubGlobal("caches", {
        keys: async () => ["workbox-precache-v2", "other-cache"],
        delete: cacheDelete,
      });

      const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
      await act(async () => {});

      let outcome: any;
      await act(async () => {
        outcome = await result.current.deleteAccount();
      });

      expect(mockSupabaseState.rpc).toHaveBeenCalledWith("delete_user_account");
      expect(mockSupabaseState.signOut).toHaveBeenCalledTimes(1);
      expect(outcome).toEqual({ success: true });
      expect(result.current.user).toBeNull();
      expect(localStorage.getItem("crime_city_saved")).toBeNull();
      expect(localStorage.getItem("noir_cache")).toBeNull();
      expect(localStorage.getItem("unrelated_key")).toBe("preserve");
      expect(sessionStorage.length).toBe(0);
      expect(deleteDatabase.mock.calls.flat()).toEqual(["requiem_game_db", "crime_city_match_recovery"]);
      expect(cacheDelete).toHaveBeenCalledWith("workbox-precache-v2");
      unmount();
    });
  });
});
