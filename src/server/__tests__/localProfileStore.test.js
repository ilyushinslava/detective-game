// @vitest-environment node
import http from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadEnvFiles, parseEnvContent, resolveServerSupabaseConfig } from "../../../server-env.mjs";
import { openProfileStore } from "../../../server-profile-store.mjs";
import { configureLocalProfileApi, localProfileApi, setStoredLocalPlayerId, setStoredLocalSessionToken } from "../../lib/localProfileApi";
import { safeLocalStorage } from "../../utils/storage";

const baseTempDir = resolve(".match-data");
mkdirSync(baseTempDir, { recursive: true });

describe("server-env (.env loader & Supabase fallback resolution)", () => {
  it("корректно парсит .env и загружает файлы с приоритетом .env.local без перезаписи системных переменных", () => {
    const dir = mkdtempSync(resolve(baseTempDir, "env-test-"));
    writeFileSync(
      resolve(dir, ".env"),
      [
        "# Комментарий",
        "PORT=2050",
        'VITE_SUPABASE_URL="https://example-project.supabase.co"',
        "VITE_SUPABASE_ANON_KEY='anon_test_placeholder'",
        "SUPABASE_SERVICE_ROLE_KEY=srv_test_placeholder # inline comment",
      ].join("\n"),
      "utf-8"
    );
    writeFileSync(resolve(dir, ".env.local"), "PORT=2099\n", "utf-8");

    const targetEnv = { EXISTING_VAR: "keep_me" };
    loadEnvFiles(dir, targetEnv);

    expect(targetEnv.EXISTING_VAR).toBe("keep_me");
    expect(targetEnv.PORT).toBe("2099");

    const resolved = resolveServerSupabaseConfig(targetEnv);
    expect(resolved.isConfigured).toBe(true);
    expect(resolved.url).toBe("https://example-project.supabase.co");
    expect(Boolean(resolved.publicKey)).toBe(true);
    expect(Boolean(resolved.serviceRoleKey)).toBe(true);
  });

  it("отключает облачный режим при пустых переменных или placeholder URL", () => {
    expect(resolveServerSupabaseConfig({}).isConfigured).toBe(false);
    expect(
      resolveServerSupabaseConfig({
        VITE_SUPABASE_URL: "https://your-project.supabase.co",
        VITE_SUPABASE_ANON_KEY: "test",
      }).isConfigured
    ).toBe(false);
    expect(parseEnvContent("INVALID LINE\nKEY=val")).toEqual({ KEY: "val" });
  });
});

describe("SQLite Profile Store (server-profile-store.mjs)", () => {
  let store;
  let dbPath;

  beforeEach(() => {
    const dir = mkdtempSync(resolve(baseTempDir, "profile-test-"));
    dbPath = resolve(dir, "dossier.sqlite");
    store = openProfileStore(dbPath);
  });

  afterEach(() => {
    store?.close();
  });

  it("создаёт профиль агента по playerId и позывному, обновляет публичные поля и блокирует накрутку монет/MMR (403)", () => {
    const init = store.initOrLoadProfile({
      playerId: "agent_device_001",
      agentName: "Инспектор Коул",
      avatarId: "c3",
    });

    expect(init.ok).toBe(true);
    expect(init.isAnonymous).toBe(true);
    expect(init.sessionToken).toMatch(/^local_tok_/);
    expect(init.profile).toMatchObject({
      id: "agent_device_001",
      nickname: "Инспектор Коул",
      agentName: "Инспектор Коул",
      avatarId: "c3",
      cash: 1500,
      mmr: 1000,
      rank: "Стажёр",
      matchesPlayed: 0,
    });

    // Легитимное обновление позывного и аватара
    const updated = store.updateProfile({
      sessionToken: init.sessionToken,
      updates: { agentName: "Шериф Блэквуд", avatarId: "c5" },
    });
    expect(updated.ok).toBe(true);
    expect(updated.profile.agentName).toBe("Шериф Блэквуд");
    expect(updated.profile.avatarId).toBe("c5");

    // Попытка прямой накрутки характеристик отклоняется античитом (аналог RLS protect_profile_stats)
    const tampered = store.updateProfile({
      sessionToken: init.sessionToken,
      updates: { cash: 999999, mmr: 5000 },
    });
    expect(tampered.ok).toBe(false);
    expect(tampered.status).toBe(403);
    expect(tampered.code).toBe("42501");
  });

  it("начисляет серверные награды, достижения, статистику по режимам и защищает от спидхака и дублей matchId", () => {
    const { sessionToken, profile: initial } = store.initOrLoadProfile({
      playerId: "agent_match_001",
      agentName: "Агент Спектр",
    });
    expect(initial.cash).toBe(1500);

    // 1. Спидхак (длительность <= 10 сек) блокируется
    const speedhack = store.recordMatchResult({
      sessionToken,
      matchId: "11111111-1111-4111-8111-111111111111",
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 3,
    });
    expect(speedhack.ok).toBe(false);
    expect(speedhack.status).toBe(400);
    expect(speedhack.code).toBe("P0001");

    // 2. Честная победа за Оперативника в режиме MANIAC_VS_OPERATIVE (45 сек, безупречная)
    const matchId = "22222222-2222-4222-8222-222222222222";
    const winRes = store.recordMatchResult({
      sessionToken,
      matchId,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 45,
      isFlawless: true,
      isTvParty: true,
      shiftsCount: 6,
    });

    expect(winRes.ok).toBe(true);
    expect(winRes.idempotent).toBe(false);
    expect(winRes.mmrDelta).toBe(25);
    expect(winRes.newMmr).toBe(1025);
    expect(winRes.profile.matchesPlayed).toBe(1);
    expect(winRes.profile.winsDetective).toBe(1);
    expect(winRes.profile.xp).toBe(50);
    expect(winRes.profile.recentMatches).toHaveLength(1);
    expect(winRes.profile.recentMatches[0].matchId).toBe(matchId);
    expect(winRes.profile.unlockedAchievements).toContain("operative_case_closed");
    expect(winRes.profile.unlockedAchievements).toContain("mastery_blitz");
    expect(winRes.profile.unlockedAchievements).toContain("mastery_flawless");
    expect(winRes.profile.unlockedAchievements).toContain("special_tv_syndicate");
    // 1500 база + 100 за победу + бонусы за открытые достижения
    expect(winRes.profile.cash).toBeGreaterThan(1600);
    expect(winRes.profile.detailedStats.totalTvMatches).toBe(1);

    const cashAfterFirstRecord = winRes.profile.cash;

    // 3. Повторная отправка того же matchId идемпотентна (награда не дублируется)
    const duplicate = store.recordMatchResult({
      sessionToken,
      matchId,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 45,
    });
    expect(duplicate.ok).toBe(true);
    expect(duplicate.idempotent).toBe(true);
    expect(duplicate.mmrDelta).toBe(0);
    expect(duplicate.cashAwarded).toBe(0);
    expect(duplicate.profile.cash).toBe(cashAfterFirstRecord);
    expect(duplicate.profile.matchesPlayed).toBe(1);
  });

  it("сохраняет гостевой прогресс при регистрации, проверяет пароль и восстанавливает профиль по коду NOIR-XXXX-XXXX", async () => {
    const guest = store.initOrLoadProfile({
      playerId: "guest_upgrade_01",
      agentName: "Детектив Морроу",
    });

    // Начисляем гостю награду за Академию (+500 монет) и победу в матче
    const tut1 = store.applyEconomyAction({
      sessionToken: guest.sessionToken,
      action: "TUTORIAL_REWARD",
      txId: "tut_guest_upgrade_01",
    });
    expect(tut1.ok).toBe(true);
    expect(tut1.profile.cash).toBe(2000);

    // Повторное начисление за Академию с другим txId тоже идемпотентно (флаг tutorial_reward_claimed)
    const tut2 = store.applyEconomyAction({
      sessionToken: guest.sessionToken,
      action: "TUTORIAL_REWARD",
      txId: "tut_guest_upgrade_02",
    });
    expect(tut2.idempotent).toBe(true);
    expect(tut2.profile.cash).toBe(2000);

    // Регистрируем аккаунт поверх гостевого профиля
    const reg = store.registerAccount({
      playerId: "guest_upgrade_01",
      sessionToken: guest.sessionToken,
      login: "Agent_Morrow",
      password: "secretPassword99",
    });

    expect(reg.ok).toBe(true);
    expect(reg.isAnonymous).toBe(false);
    expect(reg.recoveryKey).toMatch(/^NOIR-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(reg.profile.id).toBe("guest_upgrade_01");
    expect(reg.profile.cash).toBe(2000);

    // Повторная регистрация того же логина другим игроком отклоняется (409)
    const conflict = store.registerAccount({
      playerId: "another_guest_02",
      login: "agent_morrow",
      password: "anotherPassword123",
    });
    expect(conflict.ok).toBe(false);
    expect(conflict.status).toBe(409);

    // Вход с неверным паролем отклоняется (401)
    expect(store.loginAccount({ login: "agent_morrow", password: "wrongPassword" }).status).toBe(401);

    // Вход с верным паролем загружает сохранённый профиль
    const loggedIn = store.loginAccount({ login: "agent_morrow", password: "secretPassword99" });
    expect(loggedIn.ok).toBe(true);
    expect(loggedIn.profile.cash).toBe(2000);
    expect(loggedIn.profile.agentName).toBe("Детектив Морроу");

    // Восстановление по позывному + резервному ключу со сменой пароля
    const recovered = store.recoverAccount({
      identifier: "Детектив Морроу",
      recoveryKey: reg.recoveryKey,
      newPassword: "newStrongPassword77",
    });
    expect(recovered.ok).toBe(true);
    expect(recovered.profile.id).toBe("guest_upgrade_01");

    // Новый пароль работает, старый — больше нет
    expect(store.loginAccount({ login: "agent_morrow", password: "secretPassword99" }).ok).toBe(false);
    expect(store.loginAccount({ login: "agent_morrow", password: "newStrongPassword77" }).ok).toBe(true);

    // Локальный верификатор токена подтверждает сессию для GameRoomServer
    const verifier = store.createIdentityVerifier();
    const verified = await verifier(recovered.sessionToken);
    expect(verified).toMatchObject({
      status: "verified",
      profileId: "guest_upgrade_01",
    });
  });

  it("автоматически обновляет профили всех участников завершённого ТВ/онлайн-матча (recordFinalizedServerMatch)", () => {
    const p1 = store.initOrLoadProfile({ playerId: "tv_phone_1", agentName: "Агент Первый" });
    const p2 = store.initOrLoadProfile({ playerId: "tv_phone_2", agentName: "Агент Второй" });
    const p3 = store.initOrLoadProfile({ playerId: "tv_phone_3", agentName: "Агент Третий" });

    const outcomes = store.recordFinalizedServerMatch(
      {
        matchId: "33333333-3333-4333-8333-333333333333",
        mode: "SECRET_SERVICE",
        finishedAt: "2026-12-09T12:00:00.000Z",
        durationSeconds: 180,
        reason: "GAME_COMPLETED",
        winnerRole: "DETECTIVE",
        matchPot: 250,
        seats: [
          { seatNo: 0, role: "SPY", profileId: p1.profile.id, outcome: "loss", isFlawless: false },
          { seatNo: 1, role: "SPY", profileId: p2.profile.id, outcome: "loss", isFlawless: false },
          { seatNo: 2, role: "SPY", profileId: p3.profile.id, outcome: "win", isFlawless: true },
        ],
      },
      { isTvParty: true }
    );

    expect(outcomes).toHaveLength(3);

    const afterP1 = store.getProfile({ sessionToken: p1.sessionToken }).profile;
    const afterP3 = store.getProfile({ sessionToken: p3.sessionToken }).profile;

    expect(afterP1.matchesPlayed).toBe(1);
    expect(afterP1.mmr).toBe(980);
    expect(afterP1.stats.losses).toBe(1);

    expect(afterP3.matchesPlayed).toBe(1);
    expect(afterP3.mmr).toBe(1025);
    expect(afterP3.stats.wins).toBe(1);
    expect(afterP3.unlockedAchievements).toContain("spy_undercover");
    expect(afterP3.unlockedAchievements).toContain("special_tv_syndicate");
    // 1500 база + 100 награда за победу + 250 matchPot + награды за достижения
    expect(afterP3.cash).toBeGreaterThanOrEqual(1850);
  });
});

describe("Клиентский адаптер localProfileApi + HTTP API + fallback на localStorage", () => {
  let httpServer;
  let store;

  beforeEach(() => {
    safeLocalStorage.clear();
    setStoredLocalSessionToken(null);
    setStoredLocalPlayerId(null);
  });

  afterEach(async () => {
    configureLocalProfileApi({ baseUrl: null, enabled: null, fetchImpl: null });
    if (httpServer) {
      await new Promise((res) => httpServer.close(res));
      httpServer = null;
    }
    store?.close();
    store = null;
  });

  it("синхронизирует создание профиля, регистрацию, восстановление и матчи по HTTP REST API и переключается на localStorage при отключении сервера", async () => {
    const dir = mkdtempSync(resolve(baseTempDir, "api-http-test-"));
    store = openProfileStore(resolve(dir, "http-dossier.sqlite"));

    httpServer = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf-8")) : {};
        let out = { ok: false, status: 404 };
        if (req.method === "POST" && url.pathname === "/api/profile/init") {
          out = store.initOrLoadProfile({ ...body, sessionToken: token });
        } else if (req.method === "POST" && url.pathname === "/api/profile/register") {
          out = store.registerAccount({ ...body, sessionToken: token });
        } else if (req.method === "POST" && url.pathname === "/api/profile/recover") {
          out = store.recoverAccount(body);
        } else if (req.method === "POST" && url.pathname === "/api/match-result") {
          out = store.recordMatchResult({ ...body, sessionToken: token });
        } else if (req.method === "GET" && url.pathname === "/api/profile") {
          out = store.getProfile({ playerId: url.searchParams.get("playerId"), sessionToken: token });
        }
        res.writeHead(out.status || 200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(out));
      });
    });

    await new Promise((res) => httpServer.listen(0, "127.0.0.1", res));
    const port = httpServer.address().port;
    configureLocalProfileApi({ baseUrl: `http://127.0.0.1:${port}`, enabled: true });

    const initRes = await localProfileApi.initProfile({
      playerId: "http_agent_01",
      agentName: "Агент Неон",
    });
    expect(initRes.reachable).toBe(true);
    expect(initRes.data?.profile?.agentName).toBe("Агент Неон");

    const matchRes = await localProfileApi.recordMatch({
      playerId: "http_agent_01",
      matchId: "44444444-4444-4444-8444-444444444444",
      mode: "THIEF_HUNT",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 75,
    });
    expect(matchRes.reachable).toBe(true);
    expect(matchRes.data?.ok).toBe(true);
    expect(matchRes.data?.profile?.mmr).toBe(1025);

    const regRes = await localProfileApi.registerAccount({
      playerId: "http_agent_01",
      login: "neon_detective",
      password: "password12345",
    });
    expect(regRes.reachable).toBe(true);
    expect(regRes.data.ok).toBe(true);
    expect(regRes.data.recoveryKey).toMatch(/^NOIR-/);

    // Имитация работы на другом устройстве: очищаем локальный токен и восстанавливаем по коду
    setStoredLocalSessionToken(null);
    const recRes = await localProfileApi.recoverAccount({
      identifier: "neon_detective",
      recoveryKey: regRes.data.recoveryKey,
    });
    expect(recRes.reachable).toBe(true);
    expect(recRes.data.ok).toBe(true);
    expect(recRes.data.profile?.mmr).toBe(1025);

    // Останавливаем сервер — клиент обязан безопасно перейти на localStorage fallback без выброса исключений
    await new Promise((res) => httpServer.close(res));
    httpServer = null;

    const offlineReg = await localProfileApi.registerAccount({
      playerId: "static_fallback_01",
      login: "static_agent",
      password: "offlinePass123",
      agentName: "Статик Агент",
    });
    expect(offlineReg.reachable).toBe(false);
    expect(offlineReg.data.ok).toBe(true);
    expect(offlineReg.data.recoveryKey).toMatch(/^NOIR-/);
  });
});
