// src/contexts/AuthContext.tsx
// Провайдер аутентификации Supabase с поддержкой анонимного входа,
// привязки аккаунта по позывному и паролю и входа без сбора Email-адресов.

import React, { createContext, useContext, useEffect, useState, useMemo } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import {
  localProfileApi,
  getLocalArchiveStatus,
  getStoredLocalSessionToken,
  type LocalProfileResponse,
  subscribeLocalArchiveStatus,
  type LocalArchiveStatus,
} from "../lib/localProfileApi";
import { storage, safeLocalStorage, safeSessionStorage } from "../utils/storage";
import { getCurrentLanguage } from "../i18n/context";
import { ru } from "../i18n/ru";
import { en } from "../i18n/en";
import type { Language } from "../i18n/types";
import { partyService } from "../utils/partyPeer";
import { validatePlayerName } from "../utils/nameFilter";
import type { UserProfile } from "../types/profile";

const LOGIN_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

/**
 * Преобразование пользовательского позывного в виртуальный email noir.local.
 * Позволяет использовать Supabase Auth без сбора персональных данных (email).
 */
export function loginToEmail(login: string): string {
  return `${login.trim().toLowerCase()}@noir.local`;
}

/**
 * Валидация позывного (латиница, цифры, знак подчеркивания, 3-20 символов).
 */
export function validateLogin(login: string, lang: Language = getCurrentLanguage()): string | null {
  const isEn = lang === "en";
  const trimmed = login.trim();
  if (!trimmed) {
    return isEn ? "Enter login" : "Введите позывной";
  }
  if (/[а-яА-ЯёЁ]/.test(trimmed)) {
    return isEn
      ? "Login must not contain Cyrillic (Latin letters and digits only)"
      : "Позывной не должен содержать кириллицу (только латиница и цифры)";
  }
  if (/\s/.test(trimmed)) {
    return isEn ? "Login must not contain spaces" : "Позывной не должен содержать пробелы";
  }
  if (!LOGIN_REGEX.test(trimmed)) {
    return isEn
      ? "Login may only contain Latin letters, numbers, and underscores (3 to 20 characters)"
      : "Позывной может содержать только латинские буквы, цифры и знак подчеркивания (от 3 до 20 символов)";
  }
  return null;
}

/**
 * Валидация пароля (не менее 6 символов).
 */
export function validatePassword(password: string, lang: Language = getCurrentLanguage()): string | null {
  const isEn = lang === "en";
  if (!password) {
    return isEn ? "Enter password" : "Введите пароль";
  }
  if (password.length < 6) {
    return isEn ? "Password must be at least 6 characters" : "Пароль должен содержать не менее 6 символов";
  }
  if (password.length > 128) {
    return isEn ? "Password cannot exceed 128 characters" : "Пароль не должен превышать 128 символов";
  }
  return null;
}

function localizeAuthError(
  rawError: string | undefined | null,
  fallbackRu: string,
  fallbackEn: string,
  lang: Language = getCurrentLanguage()
): string {
  const isEn = lang === "en";
  const msg = (rawError || "").trim();
  if (!msg) return isEn ? fallbackEn : fallbackRu;

  const lower = msg.toLowerCase();
  if (lower === "invalid login credentials" || lower.includes("неверный позывной или пароль")) {
    return isEn ? "Invalid login or password" : "Неверный позывной или пароль";
  }
  if (lower.includes("уже занят") || lower.includes("already registered") || lower.includes("already exists")) {
    return isEn ? "Callsign is already taken" : "Этот позывной уже занят";
  }
  if (lower.includes("слишком много попыток") || lower.includes("too many requests") || lower.includes("rate limit")) {
    return isEn ? "Too many attempts. Please try again later." : "Слишком много попыток. Повторите позже.";
  }
  if (lower.includes("сервер недоступен") || lower.includes("failed to fetch") || lower.includes("network")) {
    return isEn ? "Server is unavailable" : "Сервер недоступен";
  }
  if (lower.includes("неверный идентификатор") || lower.includes("резервный ключ")) {
    return isEn ? "Invalid identifier or backup recovery key" : "Неверный идентификатор или резервный ключ доступа";
  }
  if (isEn && /[а-яА-ЯёЁ]/.test(msg)) {
    return fallbackEn;
  }
  return !isEn && !/[а-яё]/i.test(msg) ? fallbackRu : msg;
}

export function removeLegacyRecoveryKeys(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (/^noir_recovery_key(?:_|$)/.test(key)) safeLocalStorage.removeItem(key);
    }
  } catch {
    // Storage may be disabled.
  }
}

async function clearWebStorage() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const authKey = isSupabaseConfigured && url ? "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token" : null;
  const keys = new Set(["crime_city_auth_user", "noir_local_session_token", "noir_recovery_key"]);
  if (authKey) {
    keys.add(authKey);
    keys.add(authKey + "-code-verifier");
    keys.add(authKey + "-user");
  }
  try {
    Object.keys(window.localStorage).forEach(key => keys.add(key));
  } catch {
    // Known credentials may still exist in the memory fallback.
  }
  for (const key of keys) {
    if (key === "controller_sfx_enabled" || /^(crime_city|noir|requiem|prime_suspect|tv|ws)_/.test(key) ||
        (authKey && (key === authKey || key.startsWith(authKey + "-")))) {
      safeLocalStorage.removeItem(key);
    }
  }
}

function deleteDatabase(name: string) {
  return new Promise<void>((resolve, reject) => {
    if (!window.indexedDB) return resolve();
    const request = window.indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Database still open"));
  });
}

async function clearAppCaches() {
  if (!window.caches) return;
  const names = await window.caches.keys();
  const results = await Promise.allSettled(names
    .filter(name => name.startsWith("workbox-") || name === "audio-sfx-cache")
    .map(name => window.caches.delete(name)));
  if (results.some(result => result.status === "rejected")) throw new Error("Cache deletion failed");
}

export async function clearLocalAppData(): Promise<boolean> {
  const results = await Promise.allSettled([
    clearWebStorage(),
    Promise.resolve().then(() => safeSessionStorage.clear()),
    deleteDatabase("requiem_game_db"),
    deleteDatabase("crime_city_match_recovery"),
    clearAppCaches(),
  ]);
  return results.every(result => result.status === "fulfilled");
}

export interface AuthResult {
  success: boolean;
  error?: string;
  recoveryKey?: string;
}

function connectionFailure(lang: Language): AuthResult {
  return { success: false, error: (lang === "en" ? en : ru).auth.errors.networkError };
}

export type ArchiveStorageMode = "supabase" | "local_server" | "local_device";

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isAnonymous: boolean;
  isCloudConnected: boolean;
  storageMode: ArchiveStorageMode;
  signInAnonymously: () => Promise<void>;
  linkAccount: (login: string, password: string) => Promise<AuthResult>;
  signIn: (login: string, password: string) => Promise<AuthResult>;
  recoverAccount?: (identifier: string, recoveryKey: string, newPassword?: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<AuthResult>;
}

function persistSyncedLocalProfile(ownerId: string | null, profile?: UserProfile): void {
  if (!profile) return;
  const key = "crime_city_owned_profile:" + (ownerId ?? "guest");
  storage.setSyncAndPersist(key, profile);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("noir_local_profile_synced", {
        detail: { key, profile },
      })
    );
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// initProfile writes an array of IDs, but the legacy API reads an object.
function prepareOfflineAccountIds() {
  const key = "noir_local_offline_accounts";
  const records = safeLocalStorage.getJSON<unknown>(key, null);
  if (!Array.isArray(records)) return;
  const ids = records.filter(record => typeof record?.id === "string" && record.id)
    .map(record => ({ id: record.id }));
  safeLocalStorage.setJSON(key, { ...ids });
}

function readSavedUser(): User | null {
  const savedUser = safeLocalStorage.getJSON<User | null>("crime_city_auth_user", null);
  return typeof savedUser?.id === "string" && savedUser.id.length > 0 ? savedUser : null;
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(() => {
    if (isSupabaseConfigured) return null;
    const savedUser = readSavedUser();
    const savedToken = getStoredLocalSessionToken();
    if (savedUser && savedToken) {
      return { access_token: savedToken, user: savedUser } as unknown as Session;
    }
    return null;
  });
  const [user, setUser] = useState<User | null>(readSavedUser);
  const [isLoading, setIsLoading] = useState(true);
  const [localArchiveStatus, setLocalArchiveStatus] = useState<LocalArchiveStatus>(() => getLocalArchiveStatus());

  useEffect(() => {
    return subscribeLocalArchiveStatus(setLocalArchiveStatus);
  }, []);

  useEffect(() => {
    if (isLoading) {
      partyService.setMatchIdentityToken(null, false);
      return;
    }
    partyService.setMatchIdentityToken(session?.access_token ?? null, !session || Boolean(session.user.is_anonymous));
  }, [session, isLoading]);

  useEffect(() => {
    let isMounted = true;

    let revision = 0;
    const onStorage = (event: StorageEvent) => {
      if (event.newValue !== null || (event.key !== null && event.key !== "crime_city_auth_user" &&
          event.key !== "noir_local_session_token")) return;
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      revision++;
      setSession(null);
      setUser(null);
      setIsLoading(false);
    };

    async function initAuth() {
      const current = ++revision;
      try {
        const { data, error } = isSupabaseConfigured
          ? await supabase.auth.getSession()
          : { data: { session: null }, error: null };
        if (!isMounted || current !== revision) return;
        if (error) {
          console.warn("[Auth] Ошибка получения сессии:", error.message);
          return;
        }

        if (data?.session) {
          if (isMounted) {
            setSession(data.session);
            setUser(data.session.user);
            safeLocalStorage.setJSON("crime_city_auth_user", data.session.user);
            setIsLoading(false);
          }
          return;
        }

        // Если облако Supabase не настроено — инициализируем или загружаем досье в локальном SQLite сервере
        if (!isSupabaseConfigured) {
          const savedCallsign = safeLocalStorage.getItem("crime_city_callsign") || undefined;
          const savedGuest = safeLocalStorage.getJSON<UserProfile | null>("crime_city_owned_profile:guest", null);
          prepareOfflineAccountIds();
          const initRes = await localProfileApi.initProfile({
            playerId: savedGuest?.id,
            agentName: savedCallsign || savedGuest?.agentName || savedGuest?.nickname,
            avatarId: savedGuest?.avatarId || savedGuest?.avatar,
          });
          if (initRes.reachable && initRes.data?.ok && initRes.data.user && isMounted && current === revision) {
            const localUser = initRes.data.user as unknown as User;
            const token = initRes.data.sessionToken || getStoredLocalSessionToken();
            setUser(localUser);
            safeLocalStorage.setJSON("crime_city_auth_user", localUser);
            if (token) {
              setSession({ access_token: token, user: localUser } as unknown as Session);
            }
            const ownerId = localUser.is_anonymous ? null : localUser.id;
            persistSyncedLocalProfile(ownerId, initRes.data.profile);
          }
          return;
        }

        // Если сессии нет — выполняем бесшовный анонимный вход в Supabase
        if (isSupabaseConfigured) {
          const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
          if (anonError) {
            console.warn("[Auth] Ошибка анонимной авторизации:", anonError.message);
          } else if (anonData?.session && isMounted && current === revision) {
            setSession(anonData.session);
            setUser(anonData.session.user);
            safeLocalStorage.setJSON("crime_city_auth_user", anonData.session.user);
          }
        }
      } catch (err) {
        console.warn("[Auth] Ошибка инициализации аутентификации:", err);
      } finally {
        if (isMounted && current === revision) {
          setIsLoading(false);
        }
      }
    }

    initAuth();

    const authListener = isSupabaseConfigured && supabase.auth.onAuthStateChange((event, currentSession) => {
      if (!currentSession && event !== "SIGNED_OUT") return;
      if (isMounted) {
        setSession(currentSession);
        const currentUser = currentSession?.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          safeLocalStorage.setJSON("crime_city_auth_user", currentUser);
        } else {
          safeLocalStorage.removeItem("crime_city_auth_user");
        }
        setIsLoading(false);
      }
    }).data;

    const retry = () => {
      if (!isSupabaseConfigured) void initAuth();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", retry);
    return () => {
      isMounted = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", retry);
      if (authListener) authListener.subscription.unsubscribe();
    };
  }, []);

  const signInAnonymously = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      setSession(data.session);
      setUser(data.user);
      if (data.user) {
        safeLocalStorage.setJSON("crime_city_auth_user", data.user);
      }
    } catch (err) {
      console.error("[Auth] Ошибка анонимного входа:", err);
    } finally {
      setIsLoading(false);
    }
  };

  function acceptLocalAccount(data: LocalProfileResponse, lang: Language): AuthResult {
    if (!data.user?.id || !data.sessionToken || data.user.is_anonymous || data.profile?.id !== data.user.id) {
      return connectionFailure(lang);
    }
    const account = data.user as unknown as User;
    setSession({ access_token: data.sessionToken, user: account } as Session);
    setUser(account);
    safeLocalStorage.setJSON("crime_city_auth_user", account);
    persistSyncedLocalProfile(account.id, data.profile);
    return { success: true, recoveryKey: data.recoveryKey };
  }

  const linkAccount = async (login: string, password: string): Promise<AuthResult> => {
    const lang = getCurrentLanguage();
    const loginErr = validateLogin(login, lang);
    if (loginErr) return { success: false, error: loginErr };

    const passErr = validatePassword(password, lang);
    if (passErr) return { success: false, error: passErr };

    const check = validatePlayerName(login.trim(), lang);
    if (!check.isValid) return { success: false, error: check.error };
    const email = loginToEmail(login);

    if (!isSupabaseConfigured) {
      // Автономный режим: локальный SQLite сервер server-standalone.mjs
      const savedGuest = safeLocalStorage.getJSON<UserProfile | null>("crime_city_owned_profile:guest", null);
      const { data } = await localProfileApi.registerAccount({
        playerId: user?.id || savedGuest?.id,
        login: login.trim(),
        password,
      });

      if (data.status === 503) return connectionFailure(lang);
      if (!data.ok) {
        return {
          success: false,
          error: localizeAuthError(data.error, "Ошибка создания профиля", "Failed to create profile", lang),
        };
      }

      return acceptLocalAccount(data, lang);
    }

    try {
      if (!session) {
        const guest = await supabase.auth.signInAnonymously();
        if (guest.error || !guest.data.session) return connectionFailure(lang);
      } else if (!session.user.is_anonymous) {
        return { success: false, error: lang === "en" ? "Sign out first" : "Сначала выйдите из текущего аккаунта" };
      }
      const { data, error } = await supabase.auth.updateUser({
        email,
        password,
        data: { login: login.trim(), agent_name: login.trim() },
      });

      if (error) {
        return {
          success: false,
          error: localizeAuthError(error.message, "Ошибка привязки аккаунта", "Failed to link account", lang),
        };
      }

      if (!data.user || data.user.is_anonymous || data.user.email?.toLowerCase() !== email) {
        return { success: false, error: lang === "en" ? "Account was not confirmed" : "Сервер не подтвердил регистрацию" };
      }
      setUser(data.user);
      setSession(previous => previous && { ...previous, user: data.user });
      safeLocalStorage.setJSON("crime_city_auth_user", data.user);
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: localizeAuthError(err?.message, "Ошибка привязки аккаунта", "Failed to link account", lang),
      };
    }
  };

  /**
   * Вход по позывному и паролю на новом устройстве или после переустановки.
   */
  const signIn = async (login: string, password: string): Promise<AuthResult> => {
    const lang = getCurrentLanguage();
    const loginErr = validateLogin(login, lang);
    if (loginErr) return { success: false, error: loginErr };

    const passErr = validatePassword(password, lang);
    if (passErr) return { success: false, error: passErr };

    const email = loginToEmail(login);

    if (!isSupabaseConfigured) {
      // Автономный режим: вход через локальный SQLite сервер
      const { data } = await localProfileApi.loginAccount({
        login: login.trim(),
        password,
      });
      if (data.status === 503) return connectionFailure(lang);
      if (!data.ok) {
        return {
          success: false,
          error: localizeAuthError(data.error, "Неверный позывной или пароль", "Invalid login or password", lang),
        };
      }
      return acceptLocalAccount(data, lang);
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return {
          success: false,
          error: localizeAuthError(error.message, "Неверный позывной или пароль", "Invalid login or password", lang),
        };
      }

      if (!data?.session) return connectionFailure(lang);
      setSession(data.session);
      setUser(data.session.user);
      safeLocalStorage.setJSON("crime_city_auth_user", data.session.user);

      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: localizeAuthError(err?.message, "Ошибка входа в аккаунт", "Failed to sign in", lang),
      };
    }
  };

  const recoverAccount = async (
    identifier: string,
    recoveryKey: string,
    newPassword?: string
  ): Promise<AuthResult> => {
    const lang = getCurrentLanguage();
    const isEn = lang === "en";
    const cleanId = identifier.trim();
    const cleanKey = recoveryKey.trim();
    if (!cleanId) {
      return {
        success: false,
        error: isEn ? "Enter callsign or agent ID" : "Укажите позывной или ID агента",
      };
    }
    if (!cleanKey) {
      return {
        success: false,
        error: isEn ? "Enter backup recovery key" : "Введите резервный ключ доступа",
      };
    }
    if (newPassword && newPassword.length < 6) {
      return {
        success: false,
        error: isEn
          ? "New password must be at least 6 characters"
          : "Новый пароль должен содержать не менее 6 символов",
      };
    }

    if (isSupabaseConfigured) {
      return {
        success: false,
        error: isEn
          ? "Recovery with a local backup key is only available in standalone server mode"
          : "Восстановление по локальному резервному ключу доступно в автономном серверном режиме",
      };
    }

    const { data } = await localProfileApi.recoverAccount({
      identifier: cleanId,
      recoveryKey: cleanKey,
      newPassword: newPassword || undefined,
    });

    if (data.status === 503) return connectionFailure(lang);
    if (!data.ok || !data.user) {
      return {
        success: false,
        error: localizeAuthError(
          data.error,
          "Неверный идентификатор или резервный ключ доступа",
          "Invalid identifier or backup recovery key",
          lang
        ),
      };
    }

    return acceptLocalAccount(data, lang);
  };

  const signOut = async () => {
    setIsLoading(true);
    try {
      if (isSupabaseConfigured) {
        await supabase.auth.signOut({ scope: "local" });
      } else {
        void localProfileApi.logoutAccount();
      }
      setSession(null);
      setUser(null);
      safeLocalStorage.removeItem("crime_city_auth_user");
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Удаление аккаунта и пользовательских данных (152-ФЗ / Google Play / RuStore).
   * Вызывает RPC или очищает профиль и метаданные в Supabase, завершает сессию и чистит localStorage.
   */
  const deleteAccount = async (): Promise<AuthResult> => {
    const lang = getCurrentLanguage();
    setIsLoading(true);
    try {
      if (isSupabaseConfigured && user?.id) {
        // Direct DELETE is forbidden by RLS. Keep local data until the RPC confirms deletion.
        const { error } = await supabase.rpc("delete_user_account");
        if (error) throw error;
        await supabase.auth.signOut();
      } else {
        prepareOfflineAccountIds();
        const { reachable, data } = await localProfileApi.deleteAccount(user?.id);
        if (data?.ok !== true || (!reachable && !data.localOnly)) {
          return {
            success: false,
            error: localizeAuthError(
              data?.error,
              "Сервер не подтвердил удаление аккаунта. Повторите попытку.",
              "Server did not confirm account deletion. Please try again.",
              lang
            ),
          };
        }
      }

      setSession(null);
      setUser(null);
      if (!await clearLocalAppData()) {
        return { success: false, error: lang === "en"
          ? "Account deleted. Close other tabs and retry local data reset in Settings."
          : "Аккаунт удалён. Закройте другие вкладки и повторите сброс данных в настройках." };
      }
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: localizeAuthError(err?.message, "Ошибка удаления аккаунта", "Failed to delete account", lang),
      };
    } finally {
      setIsLoading(false);
    }
  };

  const isAnonymous = user ? Boolean(user.is_anonymous) : true;
  const storageMode: ArchiveStorageMode = isSupabaseConfigured
    ? "supabase"
    : localArchiveStatus === "fallback"
      ? "local_device"
      : "local_server";

  const value = useMemo(
    () => ({
      user,
      session,
      isLoading,
      isAnonymous,
      isCloudConnected: isSupabaseConfigured,
      storageMode,
      signInAnonymously,
      linkAccount,
      signIn,
      recoverAccount,
      signOut,
      deleteAccount,
    }),
    [user, session, isLoading, isAnonymous, storageMode]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth должен использоваться внутри AuthProvider");
  }
  return context;
}

/**
 * Безопасная версия useAuth, возвращающая дефолтный офлайн-стейт при отсутствии AuthProvider
 * (позволяет компонентам рендериться в изолированных тестах).
 */
export function useAuthSafe(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      user: null,
      session: null,
      isLoading: false,
      isAnonymous: true,
      isCloudConnected: false,
      storageMode: isSupabaseConfigured ? "supabase" : "local_server",
      signInAnonymously: async () => {},
      linkAccount: async () => ({ success: true }),
      signIn: async () => ({ success: true }),
      recoverAccount: async () => ({ success: true }),
      signOut: async () => {},
      deleteAccount: async () => ({ success: true }),
    };
  }
  return context;
}
