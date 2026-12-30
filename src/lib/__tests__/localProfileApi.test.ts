// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { configureLocalProfileApi, localProfileApi } from "../localProfileApi";
import { isRenderHost } from "../../config/gateway";

describe("localProfileApi Render cold-start timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    configureLocalProfileApi({ baseUrl: null, enabled: null, fetchImpl: null });
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("распознаёт хосты *.onrender.com", () => {
    expect(isRenderHost("https://detective-game-server.onrender.com")).toBe(true);
    expect(isRenderHost("game.onrender.com:443")).toBe(true);
    expect(isRenderHost("https://example.com")).toBe(false);
    expect(isRenderHost("http://localhost:1999")).toBe(false);
  });

  it("ждёт до 45 с на *.onrender.com и не обрывает вход на 12 с", async () => {
    let resolveFetch!: (res: Response) => void;
    let aborted = false;

    const fetchMock = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
      });
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });

    configureLocalProfileApi({
      enabled: true,
      baseUrl: "https://detective-game-server.onrender.com",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const loginPromise = localProfileApi.loginAccount({
      login: "agent_one",
      password: "secret-password",
    });

    await vi.advanceTimersByTimeAsync(35_000);
    expect(aborted).toBe(false);

    resolveFetch(
      new Response(
        JSON.stringify({
          ok: true,
          sessionToken: "tok_123",
          user: { id: "u1", is_anonymous: false },
          profile: { id: "u1", agentName: "agent_one" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await loginPromise;
    expect(result.reachable).toBe(true);
    expect(result.data.ok).toBe(true);
  });

  it("обрывает запрос на обычном хосте через 12 с", async () => {
    let aborted = false;
    const fetchMock = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    configureLocalProfileApi({
      enabled: true,
      baseUrl: "https://api.example.com",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const loginPromise = localProfileApi.loginAccount({
      login: "agent_one",
      password: "secret-password",
    });

    await vi.advanceTimersByTimeAsync(11_999);
    expect(aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    const result = await loginPromise;
    expect(aborted).toBe(true);
    expect(result.reachable).toBe(false);
  });
});
