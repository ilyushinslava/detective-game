// src/lib/supabase.ts
// Клиент Supabase с поддержкой Graceful Degradation (Offline-First)

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../types/database";
import {
  calculateMatchCashReward,
  calculateMmrDelta,
  clampMatchDuration,
  isKnownMode,
  resolveMatchOutcome,
} from "../utils/matchRewards";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured: boolean = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  typeof supabaseUrl === "string" &&
  supabaseUrl.startsWith("http") &&
  !supabaseUrl.includes("your-project.supabase.co")
);

// Fallback Mock-клиент для оффлайн режима или тестового стенда без облачных ключей
function createMockSupabaseClient(): SupabaseClient<Database> {
  // Оффлайн-зеркало серверного состояния: хранит уже обработанные match_id,
  // чтобы повторный вызов RPC не начислял награду дважды.
  const recordedMatches = new Map<
    string,
    { is_winner: boolean; mmr_delta: number; cash_awarded: number; duration_seconds: number }
  >();
  const mockProfileState = { mmr: 1000, cash: 1500 };

  const mockAuth = {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: { id: "mock_user_1" } }, error: null }),
    signInAnonymously: async () => {
      const mockUserId = "local_anon_" + Math.random().toString(36).substring(2, 9);
      return {
        data: {
          user: { id: mockUserId, is_anonymous: true } as any,
          session: { user: { id: mockUserId } } as any,
        },
        error: null,
      };
    },
    signOut: async () => ({ error: null }),
    onAuthStateChange: () => ({
      data: { subscription: { unsubscribe: () => {} } },
    }),
  };

  const createQueryBuilder = (tableName: string) => {
    let updatePayload: any = null;

    const builder: any = {
      select: () => builder,
      insert: () => builder,
      update: (payload: any) => {
        updatePayload = payload;
        return builder;
      },
      delete: () => builder,
      eq: () => builder,
      order: () => builder,
      limit: () => builder,
      single: async () => {
        const res = await builder;
        return res;
      },
      maybeSingle: async () => {
        const res = await builder;
        return res;
      },
      then: (resolve: any) => {
        // Симуляция RLS и триггера protect_profile_stats для таблицы profiles
        if (tableName === "profiles" && updatePayload) {
          const forbiddenFields = [
            "mmr",
            "cash",
            "xp",
            "level",
            "rank",
            "matches_played",
            "wins_detective",
            "wins_maniac",
            "id",
            "created_at",
          ];
          const attemptedKeys = Object.keys(updatePayload);
          const hasForbidden = attemptedKeys.some((k) => forbiddenFields.includes(k));

          if (hasForbidden) {
            return Promise.resolve({
              data: null,
              error: {
                message: 'new row violates row-level security policy for table "profiles" (permission denied)',
                code: "42501",
                status: 403,
              },
            }).then(resolve);
          }
        }

        return Promise.resolve({ data: updatePayload ? [updatePayload] : [], error: null }).then(resolve);
      },
    };
    return builder;
  };

  return {
    auth: mockAuth as any,
    from: (table: string) => createQueryBuilder(table),
    rpc: async (fnName: string, params: any) => {
      if (fnName === "record_match_result") {
        // Античит 0: match_id обязателен (ключ идемпотентности)
        if (!params?.p_match_id) {
          return {
            data: null,
            error: {
              message: "Античит: match_id обязателен для фиксации результата матча",
              code: "22023",
              status: 400,
            },
          };
        }

        const mode = params?.p_mode;
        const role = params?.p_role;
        const winnerRole = params?.p_winner_role;

        // Валидация режима и роли (как в серверной функции)
        if (!isKnownMode(mode)) {
          return {
            data: null,
            error: {
              message: `Античит: неизвестный режим матча (${mode})`,
              code: "22023",
              status: 400,
            },
          };
        }

        // Античит 1: Проверка длительности матча (> 10 секунд)
        if (
          params?.p_duration_seconds === undefined ||
          params?.p_duration_seconds === null ||
          params.p_duration_seconds <= 10
        ) {
          return {
            data: null,
            error: {
              message: "Античит: подозрительная длительность матча. Матч не может завершиться быстрее 11 секунд.",
              code: "P0001",
              status: 400,
            },
          };
        }

        // Античит 2: идемпотентность — повторный match_id не начисляет награду
        const existing = recordedMatches.get(params.p_match_id);
        if (existing) {
          return {
            data: {
              ok: true,
              idempotent: true,
              match_id: params.p_match_id,
              is_winner: existing.is_winner,
              mmr_delta: 0,
              cash_awarded: 0,
              new_mmr: mockProfileState.mmr,
              new_cash: mockProfileState.cash,
              duration_seconds: existing.duration_seconds,
            },
            error: null,
          };
        }

        const durationSeconds = clampMatchDuration(mode, params.p_duration_seconds);
        // Клиентские p_is_winner / p_mmr_delta — только подсказки, сервер пересчитывает
        const isWinner = resolveMatchOutcome({
          mode,
          role,
          winnerRole,
          fallbackIsWinner: params?.p_is_winner,
        });
        const mmrDelta = calculateMmrDelta(isWinner);
        const cashAwarded = calculateMatchCashReward(isWinner);

        mockProfileState.mmr = Math.max(100, mockProfileState.mmr + mmrDelta);
        mockProfileState.cash = Math.max(0, mockProfileState.cash + cashAwarded);

        recordedMatches.set(params.p_match_id, {
          is_winner: isWinner,
          mmr_delta: mmrDelta,
          cash_awarded: cashAwarded,
          duration_seconds: durationSeconds,
        });

        return {
          data: {
            ok: true,
            idempotent: false,
            match_id: params.p_match_id,
            is_winner: isWinner,
            mmr_delta: mmrDelta,
            cash_awarded: cashAwarded,
            new_mmr: mockProfileState.mmr,
            new_cash: mockProfileState.cash,
            duration_seconds: durationSeconds,
          },
          error: null,
        };
      }

      return { data: null, error: null };
    },
  } as unknown as SupabaseClient<Database>;
}

// Ленивый прокси-клиент Supabase: загружает @supabase/supabase-js (vendor-supabase)
// динамически только при первом фактическом обращении, не попадая в критический путь первого экрана и TV_DISPLAY.
function createLazySupabaseClient(): SupabaseClient<Database> {
  let clientPromise: Promise<SupabaseClient<Database>> | null = null;

  const getClient = (): Promise<SupabaseClient<Database>> => {
    if (!clientPromise) {
      clientPromise = import("@supabase/supabase-js").then(({ createClient }) =>
        createClient<Database>(supabaseUrl as string, supabaseAnonKey as string, {
          global: {
            fetch: (input, init) => {
              const deadline =
                typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
                  ? AbortSignal.timeout(8000)
                  : undefined;
              const signal =
                deadline && init?.signal && typeof AbortSignal.any === "function"
                  ? AbortSignal.any([init.signal, deadline])
                  : init?.signal ?? deadline;
              return fetch(input, { ...init, signal });
            },
          },
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        }),
      ).catch(error => {
        clientPromise = null;
        throw error;
      });
    }
    return clientPromise;
  };

  const lazyAuth = {
    getSession: () => getClient().then((c) => c.auth.getSession()),
    getUser: (jwt?: string) => getClient().then((c) => c.auth.getUser(jwt)),
    signInAnonymously: (credentials?: Parameters<SupabaseClient<Database>["auth"]["signInAnonymously"]>[0]) =>
      getClient().then((c) => c.auth.signInAnonymously(credentials)),
    signInWithPassword: (credentials: Parameters<SupabaseClient<Database>["auth"]["signInWithPassword"]>[0]) =>
      getClient().then((c) => c.auth.signInWithPassword(credentials)),
    updateUser: (
      attributes: Parameters<SupabaseClient<Database>["auth"]["updateUser"]>[0],
      options?: Parameters<SupabaseClient<Database>["auth"]["updateUser"]>[1],
    ) => getClient().then((c) => c.auth.updateUser(attributes, options)),
    signOut: (options?: Parameters<SupabaseClient<Database>["auth"]["signOut"]>[0]) =>
      getClient().then((c) => c.auth.signOut(options)),
    onAuthStateChange: (callback: Parameters<SupabaseClient<Database>["auth"]["onAuthStateChange"]>[0]) => {
      let unsubscribed = false;
      let realUnsubscribe: (() => void) | null = null;
      const subscribe = () => {
        void getClient().then((c) => {
          if (unsubscribed) return;
          const { data } = c.auth.onAuthStateChange(callback);
          realUnsubscribe = () => data.subscription.unsubscribe();
          if (unsubscribed) realUnsubscribe();
        }).catch(error => {
          if (unsubscribed) return;
          console.warn("[Auth] Не удалось подписаться на изменения сессии", error);
          window.addEventListener("online", subscribe, { once: true });
        });
      };
      subscribe();
      return {
        data: {
          subscription: {
            id: "lazy-auth-sub",
            callback,
            unsubscribe: () => {
              unsubscribed = true;
              window.removeEventListener("online", subscribe);
              realUnsubscribe?.();
            },
          },
        },
      };
    },
  };

  const createLazyQueryBuilder = (table: string) => {
    const ops: Array<{ method: string; args: unknown[] }> = [];
    const execute = () =>
      getClient().then((c) => {
        let query: any = (c as any).from(table);
        for (const op of ops) {
          query = query[op.method](...op.args);
        }
        return query;
      });

    const proxy: any = new Proxy(
      {},
      {
        get(_target, prop: string | symbol) {
          if (prop === "then") {
            return (onFulfilled?: any, onRejected?: any) => execute().then(onFulfilled, onRejected);
          }
          if (prop === "catch") {
            return (onRejected?: any) => execute().catch(onRejected);
          }
          if (prop === "finally") {
            return (onFinally?: any) => execute().finally(onFinally);
          }
          return (...args: unknown[]) => {
            ops.push({ method: String(prop), args });
            return proxy;
          };
        },
      },
    );
    return proxy;
  };

  return {
    auth: lazyAuth as any,
    from: (table: string) => createLazyQueryBuilder(table),
    rpc: (fn: string, params?: any, options?: any) =>
      getClient().then((c) => (c as any).rpc(fn, params, options)),
  } as unknown as SupabaseClient<Database>;
}

export const supabase: SupabaseClient<Database> = isSupabaseConfigured
  ? createLazySupabaseClient()
  : createMockSupabaseClient();
