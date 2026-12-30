// @vitest-environment node
import { SlidingWindowRateLimiter } from "../rateLimit";
import { createProfileHandler } from "../../../server/standalone/profileRoutes.mjs";
import { createHttpHelpers } from "../../../server/standalone/httpHelpers.mjs";
import { Readable } from "node:stream";
import http from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEnvFiles, parseEnvContent, resolveServerSupabaseConfig } from "../../../server-env.mjs";
import { hashSecret } from "../../../server/profileStore/authHelpers.mjs";
import { openDatabase } from "../../../server/profileStore/schema.mjs";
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

    expect(resolveServerSupabaseConfig(targetEnv)).toMatchObject({ isConfigured: false, serviceRoleKey: "", url: "" });
    targetEnv.STANDALONE_SUPABASE_URL = "https://example-project.supabase.co";
    expect(resolveServerSupabaseConfig({ ...targetEnv, SUPABASE_SERVICE_ROLE_KEY: "" }).isConfigured).toBe(false);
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

  it.each([-1, 0, 1])("API и проверка личности при TTL + %i мс", async (offset) => {
    const start = Date.UTC(2026, 0, 1);
    const expiry = start + 30 * 24 * 60 * 60 * 1000;
    const clock = vi.spyOn(Date, "now").mockReturnValue(start);
    try {
      const { sessionToken, profile } = store.initOrLoadProfile({ playerId: "ttl_agent_001", agentName: "Агент" });
      const verify = store.createIdentityVerifier();
      clock.mockReturnValue(expiry + offset);
      const response = store.getProfile({ sessionToken });
      if (offset < 0) {
        expect(response).toMatchObject({ ok: true, status: 200, profile: { id: profile.id } });
        expect(await verify(sessionToken)).toEqual({ status: "verified", profileId: profile.id, expiresAt: expiry });
      } else {
        expect(response).toMatchObject({ ok: false, status: 401 });
        expect(await verify(sessionToken)).toEqual({ status: "invalid" });
      }
    } finally {
      clock.mockRestore();
    }
  });

  it("ошибка SQLite откатывает изменение и после повторного открытия базы", () => {
    const { sessionToken, profile } = store.initOrLoadProfile({ playerId: "rollback_001", agentName: "Агент" });
    store.close();
    store = null;
    const { db, transaction } = openDatabase(dbPath);
    try {
      const cash = () => db.prepare("SELECT cash FROM local_profiles WHERE id = ?").get(profile.id).cash;
      expect(() => transaction(() => {
        db.prepare("UPDATE local_profiles SET cash = cash + 10 WHERE id = ?").run(profile.id);
        expect(cash()).toBe(profile.cash + 10);
        db.prepare("UPDATE local_profiles SET agent_name = NULL WHERE id = ?").run(profile.id);
      })).toThrow(/NOT NULL/);
      expect(db.isTransaction).toBe(false);
      expect(cash()).toBe(profile.cash);
    } finally {
      db.close();
    }
    store = openProfileStore(dbPath);
    expect(store.getProfile({ sessionToken }).profile).toEqual(profile);
  });

  it("повтор txId требует того же владельца, действия и суммы", () => {
    const first = store.initOrLoadProfile({ playerId: "agent_first_001", agentName: "Первый" });
    const second = store.initOrLoadProfile({ playerId: "agent_second_002", agentName: "Второй" });
    const stakeSeat = { matchId: "m", seatNo: 0, amount: 250, profileId: first.profile.id };
    const tx = { sessionToken: first.sessionToken, action: "RESERVE_BET", amount: 250, txId: "stake:m:0", stakeSeat };
    expect(store.applyEconomyAction({ ...tx, stakeSeat: undefined }).status).toBe(403);
    expect(store.applyEconomyAction(tx).ok).toBe(true);
    expect(store.applyEconomyAction({ ...tx, txId: "different" }).idempotent).toBe(true);
    for (const change of [{ sessionToken: second.sessionToken }, { amount: 500 }]) {
      expect(store.applyEconomyAction({ ...tx, ...change }).status).toBe(403);
    }
    for (const change of [{ action: "REFUND_BET" }, { amount: 500, stakeSeat: { ...stakeSeat, amount: 500 } }]) {
      expect(store.applyEconomyAction({ ...tx, ...change }).status).toBe(409);
    }
    expect(store.getProfile({ sessionToken: first.sessionToken }).profile.cash).toBe(first.profile.cash - 250);
  });

  it.each([2, 4, undefined])("возврат за одно место при числе участников %s", async seatCount => {
    const { sessionToken, profile } = store.initOrLoadProfile({ playerId: "refund_agent_01", agentName: "Первый" });
    if (seatCount) {
      const stakeSeat = { matchId: "m", seatNo: 0, amount: 150, profileId: profile.id };
      expect(store.applyEconomyAction({ sessionToken, action: "RESERVE_BET", amount: 150, stakeSeat }).ok).toBe(true);
    }
    const handler = createProfileHandler({
      profileStore: store, SlidingWindowRateLimiter: class {},
      readJsonBody: async () => ({ action: "REFUND_BET", matchId: "m", seatNo: 0, amount: 9999 }),
      matchResults: { recover: () => ({ matchId: "m", seatCount, matchPot: 1000, seat: { seatNo: 0, outcome: "draw", profileId: profile.id } }) },
    });
    const req = { method: "POST", headers: { "x-match-recovery-key": "a".repeat(43) } };
    const res = { writeHead(status) { this.status = status; }, end() {} };
    for (let i = 0; i < 2; i++) await handler(req, res, { apiPath: "/api/profile/economy", sessionToken });
    expect(res.status).toBe(seatCount ? 200 : 403);
    expect(store.getProfile({ sessionToken }).profile.cash).toBe(profile.cash);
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

  it("закрепляет один позывной при параллельной регистрации", async () => {
    const results = await Promise.all(["Fox_77", "fox_77"].map(login =>
      store.registerAccount({ login, agentName: "Other", password: "example" })));
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    expect(results.find(r => !r.ok).error).toBe("Этот позывной уже занят");
    const { sessionToken, profile } = results.find(r => r.ok);
    expect(profile.agentName.toLowerCase()).toBe("fox_77");
    const updated = store.updateProfile({ sessionToken, updates: { nickname: "Other", avatarId: "c2" } });
    expect(updated.profile).toMatchObject({ nickname: profile.agentName, agentName: profile.agentName, avatarId: "c2" });
    expect((await store.registerAccount({ sessionToken, login: "FOX_77", password: "example" })).status).toBe(409);
  });

  it("DATA-01: переносит старые офлайн-матчи вместе с участниками ровно один раз", () => {
    const { sessionToken } = store.initOrLoadProfile({ playerId: "agent_legacy", agentName: "Спектр" });
    const params = { sessionToken, matchId: "legacy", mode: "THIEF_HUNT", role: "DETECTIVE",
      winnerRole: "DETECTIVE", isWinner: true, durationSeconds: 45 };
    expect(store.recordMatchResult(params).ok).toBe(true);
    store.close();
    store = null;
    const { db, transaction } = openDatabase(dbPath);
    try {
      transaction(() => db.exec(`
        PRAGMA defer_foreign_keys = ON;
        UPDATE local_matches SET id = 'legacy';
        UPDATE local_match_participants SET match_id = 'legacy';
        PRAGMA user_version = 0;
      `));
    } finally {
      db.close();
    }
    store = openProfileStore(dbPath);
    expect(store.recordMatchResult(params).idempotent).toBe(true);
    store.close();
    store = openProfileStore(dbPath);
    expect(store.recordMatchResult(params).idempotent).toBe(true);
    expect(store.recordMatchResult({ ...params, resultSource: "server", seatNo: 0 }).idempotent).toBe(false);
  });

  it("DATA-01: офлайн-запись с UUID матча не занимает серверное место", () => {
    const { sessionToken, profile } = store.initOrLoadProfile({ playerId: "agent_collision", agentName: "Спектр" });
    const matchId = "22222222-2222-4222-8222-222222222222";
    const params = { sessionToken, matchId, mode: "MANIAC_VS_OPERATIVE", role: "DETECTIVE",
      winnerRole: "DETECTIVE", isWinner: true, durationSeconds: 45 };
    const offline = { ...params, resultSource: "local_offline" };
    expect(store.recordMatchResult(offline)).toMatchObject({ ok: true, mmrDelta: 0 });
    const verified = { ...params, resultSource: "server", seatNo: 1, seatProfileId: profile.id, requireSeatProfileMatch: true };
    expect(store.recordMatchResult(verified)).toMatchObject({ ok: true, idempotent: false, mmrDelta: 25 });
    expect(store.recordMatchResult(offline).idempotent).toBe(true);
    expect(store.recordMatchResult(verified).idempotent).toBe(true);
    expect(store.recordMatchResult({ ...verified, seatNo: 0 })).toMatchObject({ ok: false, status: 409 });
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

    // 2. Честная победа за Оперативника в режиме MANIAC_VS_OPERATIVE (45 сек, безупречная, подтверждена сервером)
    const matchId = "22222222-2222-4222-8222-222222222222";
    const winRes = store.recordMatchResult({
      sessionToken,
      resultSource: "server",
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
      resultSource: "server",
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

  it("сохраняет гостевой прогресс при регистрации, проверяет пароль и восстанавливает профиль по резервному ключу", async () => {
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
    const reg = await store.registerAccount({
      playerId: "guest_upgrade_01",
      sessionToken: guest.sessionToken,
      login: "Agent_Morrow",
      password: "secretPassword99",
    });

    expect(reg.ok).toBe(true);
    expect(reg.isAnonymous).toBe(false);
    expect(reg.recoveryKey).toMatch(/^INQR-[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
    expect(reg.profile.id).toBe("guest_upgrade_01");
    expect(reg.profile.cash).toBe(2000);

    // Повторная регистрация того же логина другим игроком отклоняется (409)
    const conflict = await store.registerAccount({
      playerId: "another_guest_02",
      login: "agent_morrow",
      password: "anotherPassword123",
    });
    expect(conflict.ok).toBe(false);
    expect(conflict.status).toBe(409);

    // Вход с неверным паролем отклоняется (401)
    expect((await store.loginAccount({ login: "agent_morrow", password: "wrongPassword" })).status).toBe(401);

    // Вход с верным паролем загружает сохранённый профиль
    const loggedIn = await store.loginAccount({ login: "agent_morrow", password: "secretPassword99" });
    expect(loggedIn.ok).toBe(true);
    expect(loggedIn.profile.cash).toBe(2000);
    expect(loggedIn.profile.agentName).toBe("Agent_Morrow");

    // Восстановление по позывному + резервному ключу со сменой пароля
    const recovered = await store.recoverAccount({
      identifier: "agent_MORROW",
      recoveryKey: reg.recoveryKey,
      newPassword: "newStrongPassword77",
    });
    expect(recovered.ok).toBe(true);
    expect(recovered.profile.id).toBe("guest_upgrade_01");
    expect(recovered.recoveryKey).toMatch(/^INQR-/);
    expect((await store.recoverAccount({ identifier: "agent_morrow", recoveryKey: reg.recoveryKey })).ok).toBe(false);

    // Новый пароль работает, старый — больше нет
    expect((await store.loginAccount({ login: "agent_morrow", password: "secretPassword99" })).ok).toBe(false);
    expect((await store.loginAccount({ login: "agent_morrow", password: "newStrongPassword77" })).ok).toBe(true);

    // Локальный верификатор токена подтверждает сессию для GameRoomServer
    const verifier = store.createIdentityVerifier();
    const verified = await verifier(recovered.sessionToken);
    expect(verified).toMatchObject({
      status: "verified",
      profileId: "guest_upgrade_01",
    });
  });

  it.each([[10, 1, 0], [11, 0, 25], [5, 2, 25], [Infinity, 2.5, 0]])(
    "учитывает порог выхода при %i с и %i ходах", (durationSeconds, turnCount, delta) => {
      const owner = store.initOrLoadProfile({ playerId: "exit_test", agentName: "Агент Первый" });
      const [result] = store.recordFinalizedServerMatch({
        matchId: "33333333-3333-4333-8333-333333333338", mode: "MANIAC_VS_OPERATIVE",
        finishedAt: new Date().toISOString(), reason: "PLAYER_LEFT_EXPLICIT", durationSeconds, turnCount,
        winnerRole: "DETECTIVE", seats: [
          { seatNo: 0, profileId: owner.profile.id, role: "DETECTIVE", outcome: "win" },
          { seatNo: 1, role: "KILLER", outcome: "loss" },
        ],
      });
      expect(result.mmrDelta).toBe(delta);
      if (!delta) expect(result.profile.cash).toBe(owner.profile.cash);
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
    // Указанный в результате банк без резервов не выплачивается.
    const { db } = openDatabase(dbPath);
    try {
      expect(db.prepare("SELECT count(*) AS n FROM local_reward_ledger WHERE kind = 'AWARD_POT'").get().n).toBe(0);
    } finally { db.close(); }
    expect(afterP3.cash).toBe(1500 + outcomes[2].cashAwarded);
  });

  it("закрывает IDOR: без sessionToken запрещает чтение, обновление, экономику, матчи и удаление существующего профиля по playerId", () => {
    const victim = store.initOrLoadProfile({
      playerId: "victim_anon_01",
      agentName: "Агент Жертва",
    });
    expect(victim.ok).toBe(true);
    expect(victim.profile.id).toBe("victim_anon_01");

    // Повторный init без токена с чужим playerId создаёт новый профиль, не выдавая токен жертвы
    const hijackedInit = store.initOrLoadProfile({
      playerId: "victim_anon_01",
      agentName: "Взломщик",
    });
    expect(hijackedInit.ok).toBe(true);
    expect(hijackedInit.profile.id).not.toBe("victim_anon_01");
    expect(hijackedInit.sessionToken).not.toBe(victim.sessionToken);

    expect(store.getProfile({ playerId: "victim_anon_01" }).status).toBe(401);
    expect(store.updateProfile({ playerId: "victim_anon_01", updates: { agentName: "Хакер" } }).status).toBe(401);
    expect(
      store.applyEconomyAction({ playerId: "victim_anon_01", action: "TUTORIAL_REWARD", txId: "idor_tx_1" }).status
    ).toBe(401);
    expect(store.deleteAccount({ playerId: "victim_anon_01" }).status).toBe(401);
    expect(
      store.recordMatchResult({
        playerId: "victim_anon_01",
        matchId: "55555555-5555-4555-8555-555555555555",
        mode: "MANIAC_VS_OPERATIVE",
        role: "DETECTIVE",
        winnerRole: "DETECTIVE",
        isWinner: true,
        durationSeconds: 60,
      }).status
    ).toBe(401);

    // Профиль жертвы не изменён
    const stillIntact = store.getProfile({ sessionToken: victim.sessionToken });
    expect(stillIntact.ok).toBe(true);
    expect(stillIntact.profile.agentName).toBe("Агент Жертва");
  });

  it("блокирует произвольное начисление AWARD_POT/REFUND_BET без серверной квитанции и не начисляет MMR/монеты за офлайн-матч", () => {
    const { sessionToken, profile } = store.initOrLoadProfile({
      playerId: "econ_guard_01",
      agentName: "Агент Контроль",
    });
    expect(profile.cash).toBe(1500);
    expect(profile.mmr).toBe(1000);

    const fakePot = store.applyEconomyAction({
      sessionToken,
      action: "AWARD_POT",
      amount: 10000,
      txId: "fake_pot_1",
    });
    expect(fakePot.ok).toBe(false);
    expect(fakePot.status).toBe(403);

    const fakeRefund = store.applyEconomyAction({
      sessionToken,
      action: "REFUND_BET",
      amount: 500,
      txId: "fake_refund_1",
    });
    expect(fakeRefund.ok).toBe(false);
    expect(fakeRefund.status).toBe(403);

    // Офлайн-матч без resultSource: 'server' не должен начислять MMR и монеты
    const offlineMatch = store.recordMatchResult({
      sessionToken,
      matchId: "66666666-6666-4666-8666-666666666666",
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 90,
      resultSource: "local_offline",
    });
    expect(offlineMatch.ok).toBe(true);
    expect(offlineMatch.mmrDelta).toBe(0);
    expect(offlineMatch.cashAwarded).toBe(0);
    expect(offlineMatch.newMmr).toBe(1000);
    expect(offlineMatch.newCash).toBe(1500);
  });

  it("принимает старый ключ NOIR и заменяет его на INQR при смене пароля", async () => {
    const guest = store.initOrLoadProfile({ playerId: "legacy_key_001", agentName: "Север" });
    const login = "legacy_agent";
    const reg = await store.registerAccount({ sessionToken: guest.sessionToken, login, password: "OldPassword123" });
    expect(reg.ok).toBe(true);
    const legacy = "NOIR-ABCD-EFGH-JKMN-PQRS";
    store.close();
    store = null;
    const { db } = openDatabase(dbPath);
    try {
      db.prepare("UPDATE local_profiles SET recovery_key_hash = ? WHERE login = ?").run(await hashSecret(legacy), login);
    } finally {
      db.close();
    }
    store = openProfileStore(dbPath);
    expect(store.getProfile({ sessionToken: reg.sessionToken }).user.email).toBe("legacy_agent@underinquiry.local");
    const result = await store.recoverAccount({ identifier: login, recoveryKey: legacy, newPassword: "NewPassword123" });
    expect(result.ok).toBe(true);
    expect(result.profile.id).toBe(reg.profile.id);
    expect(result.recoveryKey).toMatch(/^INQR-(?:[A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
    expect((await store.recoverAccount({ identifier: login, recoveryKey: legacy })).ok).toBe(false);
    expect((await store.recoverAccount({ identifier: login, recoveryKey: result.recoveryKey })).ok).toBe(true);
  });

  it("отзывает токен при logoutAccount и инвалидирует все старые сессии при recoverAccount", async () => {
    const guest = store.initOrLoadProfile({ playerId: "session_rev_01", agentName: "Агент Сессия" });
    const reg = await store.registerAccount({
      sessionToken: guest.sessionToken,
      login: "session_agent",
      password: "Password123",
    });
    const login2 = await store.loginAccount({ login: "session_agent", password: "Password123" });
    expect(login2.ok).toBe(true);

    // Выход отзывает конкретную сессию
    expect(store.logoutAccount({ sessionToken: login2.sessionToken }).ok).toBe(true);
    expect(store.getProfile({ sessionToken: login2.sessionToken }).status).toBe(401);

    // Сессия reg ещё жива до recoverAccount
    expect(store.getProfile({ sessionToken: reg.sessionToken }).ok).toBe(true);

    // recoverAccount инвалидирует все старые сессии и выдаёт новую
    const recovered = await store.recoverAccount({
      identifier: "session_agent",
      recoveryKey: reg.recoveryKey,
      newPassword: "NewPassword456",
    });
    expect(recovered.ok).toBe(true);
    expect(store.getProfile({ sessionToken: reg.sessionToken }).status).toBe(401);
    expect(store.getProfile({ sessionToken: recovered.sessionToken }).ok).toBe(true);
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

  it("синхронизирует создание профиля, регистрацию, восстановление и матчи по HTTP REST API и отклоняет регистрацию без сервера", async () => {
    const dir = mkdtempSync(resolve(baseTempDir, "api-http-test-"));
    store = openProfileStore(resolve(dir, "http-dossier.sqlite"));

    httpServer = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", async () => {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf-8")) : {};
        let out = { ok: false, status: 404 };
        if (req.method === "POST" && url.pathname === "/api/profile/init") {
          out = store.initOrLoadProfile({ ...body, sessionToken: token });
        } else if (req.method === "POST" && url.pathname === "/api/profile/register") {
          out = await store.registerAccount({ ...body, sessionToken: token });
        } else if (req.method === "POST" && url.pathname === "/api/profile/recover") {
          out = await store.recoverAccount(body);
        } else if (req.method === "POST" && url.pathname === "/api/match-result") {
          out = store.recordMatchResult({ ...body, sessionToken: token, resultSource: "server" });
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
    expect(regRes.data.recoveryKey).toMatch(/^INQR-/);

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
    expect(offlineReg.data).toMatchObject({ ok: false, status: 503 });
    expect(offlineReg.data.recoveryKey).toBeUndefined();
    const login = await localProfileApi.loginAccount({ login: "static_agent", password: "offlinePass123" });
    expect(login.data.ok).toBe(false);
    expect(safeLocalStorage.getItem("noir_local_offline_accounts")).toBeNull();
  });

  it("запрещает повторную выплату банка (AWARD_POT), чужой seat.profileId и повторное использование места другим профилем", () => {
    const dir = mkdtempSync(resolve(baseTempDir, "seat-guard-"));
    const dbPath = resolve(dir, "dossier.sqlite");
    store = openProfileStore(dbPath);
    const ownerA = store.initOrLoadProfile({ playerId: "seat_owner_a", agentName: "Агент Альфа" });
    const ownerB = store.initOrLoadProfile({ playerId: "seat_owner_b", agentName: "Агент Бета" });
    const matchId = "88888888-8888-4888-8888-888888888888";

    // Запрет отдельного AWARD_POT даже при флаге verifiedServerReceipt
    const blockedAwardPot = store.applyEconomyAction({
      sessionToken: ownerA.sessionToken,
      action: "AWARD_POT",
      amount: 300,
      txId: `pot_${matchId}_0`,
      verifiedServerReceipt: true,
    });
    expect(blockedAwardPot.ok).toBe(false);
    expect(blockedAwardPot.status).toBe(403);

    // Запрет записи чужого seatProfileId и гостевого seatProfileId: null при requireSeatProfileMatch
    const foreignSeat = store.recordMatchResult({
      sessionToken: ownerB.sessionToken,
      matchId,
      seatNo: 0,
      seatProfileId: ownerA.profile.id,
      requireSeatProfileMatch: true,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      outcome: "win",
      isWinner: true,
      durationSeconds: 120,
      matchPot: 300,
      resultSource: "server",
      competitive: true,
    });
    expect(foreignSeat.ok).toBe(false);
    expect(foreignSeat.status).toBe(403);

    const guestSeat = store.recordMatchResult({
      sessionToken: ownerB.sessionToken,
      matchId,
      seatNo: 0,
      seatProfileId: null,
      requireSeatProfileMatch: true,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      outcome: "win",
      isWinner: true,
      durationSeconds: 120,
      matchPot: 300,
      resultSource: "server",
      competitive: true,
    });
    expect(guestSeat.ok).toBe(false);
    expect(guestSeat.status).toBe(403);

    // Владелец A фиксирует место 0 с банком 300 один раз
    const firstRecord = store.recordMatchResult({
      sessionToken: ownerA.sessionToken,
      matchId,
      seatNo: 0,
      seatProfileId: ownerA.profile.id,
      requireSeatProfileMatch: true,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      outcome: "win",
      isWinner: true,
      durationSeconds: 120,
      matchPot: 300,
      resultSource: "server",
      competitive: true,
    });
    expect(firstRecord.ok).toBe(true);
    expect(firstRecord.idempotent).toBe(false);
    const cashAfterFirst = firstRecord.profile.cash;
    expect(cashAfterFirst).toBe(1500 + firstRecord.cashAwarded);
    const { db } = openDatabase(dbPath);
    try {
      expect(db.prepare("SELECT count(*) AS n FROM local_reward_ledger WHERE kind = 'AWARD_POT'").get().n).toBe(0);
    } finally { db.close(); }

    // Повторная запись того же места тем же владельцем идемпотентна
    const repeatOwnerA = store.recordMatchResult({
      sessionToken: ownerA.sessionToken,
      matchId,
      seatNo: 0,
      seatProfileId: ownerA.profile.id,
      requireSeatProfileMatch: true,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      outcome: "win",
      isWinner: true,
      durationSeconds: 120,
      matchPot: 300,
      resultSource: "server",
      competitive: true,
    });
    expect(repeatOwnerA.ok).toBe(true);
    expect(repeatOwnerA.idempotent).toBe(true);
    expect(repeatOwnerA.profile.cash).toBe(cashAfterFirst);

    // Уникальность места (matchId, seatNo) независимо от профиля:
    // профиль B не может повторно использовать seatNo: 0
    const duplicateSeatOtherProfile = store.recordMatchResult({
      sessionToken: ownerB.sessionToken,
      matchId,
      seatNo: 0,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      outcome: "win",
      isWinner: true,
      durationSeconds: 120,
      matchPot: 300,
      resultSource: "server",
      competitive: true,
    });
    expect(duplicateSeatOtherProfile.ok).toBe(false);
    expect(duplicateSeatOtherProfile.status).toBe(409);
  });

  it("localProfileApi передаёт recoveryKey только в заголовке на исходный endpoint и не меняет пароль офлайн", async () => {
    const calls = [];
    configureLocalProfileApi({
      enabled: true,
      baseUrl: "http://127.0.0.1:1999",
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return {
          status: 200,
          json: async () => ({ ok: true }),
        };
      },
    });

    const key = "a".repeat(43);
    // Совпадающий endpoint — ключ идёт в X-Match-Recovery-Key и отсутствует в JSON-теле
    const okRes = await localProfileApi.recordMatch({
      playerId: "p1",
      matchId: "99999999-9999-4999-8999-999999999999",
      seatNo: 0,
      endpoint: "http://127.0.0.1:1999",
      recoveryKey: key,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 45,
    });
    expect(okRes.reachable).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].init.headers["X-Match-Recovery-Key"]).toBe(key);
    const parsedBody = JSON.parse(calls[0].init.body);
    expect(parsedBody.recoveryKey).toBeUndefined();
    expect(parsedBody.endpoint).toBeUndefined();

    // Чужой endpoint — запрос не отправляется
    const foreignRes = await localProfileApi.recordMatch({
      playerId: "p1",
      matchId: "99999999-9999-4999-8999-999999999999",
      seatNo: 0,
      endpoint: "http://evil.example:1999",
      recoveryKey: key,
      mode: "MANIAC_VS_OPERATIVE",
      role: "DETECTIVE",
      winnerRole: "DETECTIVE",
      isWinner: true,
      durationSeconds: 45,
    });
    expect(foreignRes.reachable).toBe(false);
    expect(calls).toHaveLength(1);

    configureLocalProfileApi({ enabled: false, baseUrl: null, fetchImpl: null });
    const recovery = await localProfileApi.recoverAccount({
      identifier: "static_agent", recoveryKey: "INQR-AAAA-BBBB-CCCC-DDDD", newPassword: "secretPassword99",
    });
    expect(recovery.data).toMatchObject({ ok: false, status: 503 });
    expect(safeLocalStorage.getItem("noir_local_offline_accounts")).toBeNull();
  });
});

it("ограничивает регистрацию до пяти попыток в минуту отдельно для каждого IP", async () => {
  const registerAccount = vi.fn(() => ({ ok: true }));
  const handler = createProfileHandler({
    profileStore: { registerAccount }, SlidingWindowRateLimiter, readJsonBody: async () => ({}),
  });
  const register = async (remoteAddress) => {
    const res = { writeHead(status) { this.status = status; }, end() {} };
    await handler({ method: "POST", socket: { remoteAddress } }, res, { apiPath: "/api/profile/register" });
    return res.status;
  };
  for (let i = 0; i < 5; i++) expect(await register("127.0.0.1")).toBe(200);
  expect(await register("127.0.0.1")).toBe(429);
  expect(await register("127.0.0.2")).toBe(200);
  expect(registerAccount).toHaveBeenCalledTimes(6);
});

it("ограничивает мутирующие маршруты профиля и /api/match-result по IP (429)", async () => {
  const { handleMatchResult } = await import("../../../server/standalone/matchRoutes.mjs");
  const handler = createProfileHandler({
    profileStore: {
      updateProfile: vi.fn(() => ({ ok: true })),
      applyEconomyAction: vi.fn(() => ({ ok: true })),
      deleteAccount: vi.fn(() => ({ ok: true })),
    },
    SlidingWindowRateLimiter,
    readJsonBody: async () => ({ action: "DAILY_BONUS" }),
  });

  const callProfile = async (method, apiPath, remoteAddress = "10.0.0.1") => {
    const res = { writeHead(status) { this.status = status; }, end() {} };
    await handler({ method, socket: { remoteAddress }, headers: {} }, res, {
      apiPath,
      reqUrl: new URL(`http://localhost:1999${apiPath}`),
    });
    return res.status;
  };

  for (let i = 0; i < 30; i++) expect(await callProfile("PATCH", "/api/profile")).toBe(200);
  expect(await callProfile("PATCH", "/api/profile")).toBe(429);

  for (let i = 0; i < 30; i++) expect(await callProfile("POST", "/api/profile/economy")).toBe(200);
  expect(await callProfile("POST", "/api/profile/economy")).toBe(429);

  for (let i = 0; i < 5; i++) expect(await callProfile("DELETE", "/api/profile")).toBe(200);
  expect(await callProfile("DELETE", "/api/profile")).toBe(429);

  const matchLimiter = new SlidingWindowRateLimiter(2, 60_000);
  const callMatchResult = async (remoteAddress = "10.0.0.1") => {
    const res = { writeHead(status) { this.status = status; }, end() {} };
    await handleMatchResult(
      { method: "POST", socket: { remoteAddress }, headers: {} },
      res,
      {
        readJsonBody: async () => ({ isOnline: false }),
        profileStore: { recordMatchResult: vi.fn(() => ({ ok: true })) },
        rateLimiter: matchLimiter,
      }
    );
    return res.status;
  };

  expect(await callMatchResult()).toBe(200);
  expect(await callMatchResult()).toBe(200);
  expect(await callMatchResult()).toBe(429);
  expect(await callMatchResult("10.0.0.2")).toBe(200);
});

it("HTTP ограничивает размер в байтах, отклоняет битый JSON и чужой Origin", async () => {
  const { readJsonBody, buildApiCorsHeaders } = createHttpHelpers({
    safeJsonParse: JSON.parse, resolveAllowedOrigins: () => [], isOriginAllowed: () => false,
  });
  const body = text => readJsonBody(Readable.from([Buffer.from(text)]), 4);
  await expect(body('"я"')).resolves.toBe("я");
  await expect(body('"яа"')).rejects.toMatchObject({ statusCode: 413 });
  await expect(body("{")).rejects.toMatchObject({ statusCode: 400 });
  const cors = origin => buildApiCorsHeaders({ headers: { origin, host: "localhost:1999" } });
  expect(cors("http://localhost:1999")["Access-Control-Allow-Origin"]).toBe("http://localhost:1999");
  expect(cors("https://other.invalid")["Access-Control-Allow-Origin"]).toBeUndefined();
});
