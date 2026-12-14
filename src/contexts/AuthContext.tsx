// src/contexts/AuthContext.tsx
// Провайдер аутентификации Supabase с поддержкой анонимного входа,
// привязки аккаунта по Логину/Паролю и входа без сбора Email-адресов.

import React, { createContext, useContext, useEffect, useState, useMemo } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import {
  localProfileApi,
  getLocalArchiveStatus,
  getStoredLocalSessionToken,
  setStoredLocalSessionToken,
  subscribeLocalArchiveStatus,
  type LocalArchiveStatus,
} from "../lib/localProfileApi";
import { storage, safeLocalStorage } from "../utils/storage";
import { partyService } from "../utils/partyPeer";
import type { UserProfile } from "../types/profile";

export const LOGIN_REGEX = /^[a-zA-Z0-9_]{3,20}$/;

/**
 * Преобразование пользовательского логина в виртуальный email noir.local.
 * Позволяет использовать Supabase Auth без сбора персональных данных (email).
 */
export function loginToEmail(login: string): string {
  return `${login.trim().toLowerCase()}@noir.local`;
}

/**
 * Валидация логина (латиница, цифры, знак подчеркивания, 3-20 символов).
 */
export function validateLogin(login: string): string | null {
  const trimmed = login.trim();
  if (!trimmed) {
    return "Введите логин";
  }
  if (/[а-яА-ЯёЁ]/.test(trimmed)) {
    return "Логин не должен содержать кириллицу (только латиница и цифры)";
  }
  if (/\s/.test(trimmed)) {
    return "Логин не должен содержать пробелы";
  }
  if (!LOGIN_REGEX.test(trimmed)) {
    return "Логин может содержать только латинские буквы, цифры и знак подчеркивания (от 3 до 20 символов)";
  }
  return null;
}

/**
 * Валидация пароля (не менее 6 символов).
 */
export function validatePassword(password: string): string | null {
  if (!password) {
    return "Введите пароль";
  }
  if (password.length < 6) {
    return "Пароль должен содержать не менее 6 символов";
  }
  return null;
}

export function clearLocalAppData(options: { includeProfileKeys?: boolean } = {}): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (key.startsWith("noir_") || key === "crime_city_auth_user") {
        keysToRemove.push(key);
      } else if (options.includeProfileKeys && key.startsWith("crime_city_")) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      safeLocalStorage.removeItem(key);
    }
  } catch {
    // Игнорируем ошибки доступа к storage (Private Mode / sandbox)
  }
}

export interface AuthResult {
  success: boolean;
  error?: string;
  recoveryKey?: string;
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

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(() => {
    if (isSupabaseConfigured) return null;
    const savedUser = safeLocalStorage.getJSON<User | null>("crime_city_auth_user", null);
    const savedToken = getStoredLocalSessionToken();
    if (savedUser && savedToken) {
      return { access_token: savedToken, user: savedUser } as unknown as Session;
    }
    return null;
  });
  const [user, setUser] = useState<User | null>(() =>
    safeLocalStorage.getJSON<User | null>("crime_city_auth_user", null)
  );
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

    async function initAuth() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          console.warn("[Auth] Ошибка получения сессии:", error.message);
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
          const initRes = await localProfileApi.initProfile({
            playerId: user?.id || savedGuest?.id,
            agentName: savedCallsign || savedGuest?.agentName || savedGuest?.nickname,
            avatarId: savedGuest?.avatarId || savedGuest?.avatar,
          });
          if (initRes.reachable && initRes.data?.ok && initRes.data.user && isMounted) {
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
          } else if (anonData?.session && isMounted) {
            setSession(anonData.session);
            setUser(anonData.session.user);
            safeLocalStorage.setJSON("crime_city_auth_user", anonData.session.user);
          }
        }
      } catch (err) {
        console.warn("[Auth] Ошибка инициализации аутентификации:", err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    initAuth();

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      if (isMounted) {
        setSession(currentSession);
        const currentUser = currentSession?.user ?? null;
        setUser(currentUser);
        if (currentUser) {
          safeLocalStorage.setJSON("crime_city_auth_user", currentUser);
        }
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
      authListener?.subscription.unsubscribe();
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

  /**
   * Привязка логина и пароля к текущему анонимному аккаунту.
   * Сохраняет профиль и прогресс без сбора почты.
   */
  const linkAccount = async (login: string, password: string): Promise<AuthResult> => {
    const loginErr = validateLogin(login);
    if (loginErr) return { success: false, error: loginErr };

    const passErr = validatePassword(password);
    if (passErr) return { success: false, error: passErr };

    const email = loginToEmail(login);

    if (!isSupabaseConfigured) {
      // Автономный режим: локальный SQLite сервер server-standalone.mjs с fallback на localStorage
      const savedGuest = safeLocalStorage.getJSON<UserProfile | null>("crime_city_owned_profile:guest", null);
      const currentCallsign =
        safeLocalStorage.getItem("crime_city_callsign") ||
        savedGuest?.agentName ||
        savedGuest?.nickname ||
        undefined;
      const { data } = await localProfileApi.registerAccount({
        playerId: user?.id || savedGuest?.id,
        login: login.trim(),
        password,
        agentName: currentCallsign,
      });

      if (!data.ok) {
        return { success: false, error: data.error || "Ошибка создания профиля" };
      }

      const updatedUser: any = data.user || {
        id: user?.id || `local_${Date.now()}`,
        is_anonymous: false,
        email,
        user_metadata: { login: login.trim() },
      };
      setUser(updatedUser);
      safeLocalStorage.setJSON("crime_city_auth_user", updatedUser);
      if (data.sessionToken) {
        setSession({ access_token: data.sessionToken, user: updatedUser } as unknown as Session);
      }
      if (data.profile) {
        persistSyncedLocalProfile(updatedUser.id, data.profile);
      } else if (savedGuest) {
        persistSyncedLocalProfile(updatedUser.id, { ...savedGuest, id: updatedUser.id });
      }
      return { success: true, recoveryKey: data.recoveryKey };
    }

    try {
      const { data, error } = await supabase.auth.updateUser({
        email,
        password,
        data: { login: login.trim() },
      });

      if (error) {
        return { success: false, error: error.message };
      }

      if (data?.user) {
        // Успешная привязка — пользователь перестает быть анонимным
        const updatedUser = {
          ...data.user,
          is_anonymous: false,
        };
        setUser(updatedUser as any);
        safeLocalStorage.setJSON("crime_city_auth_user", updatedUser);
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Ошибка привязки аккаунта" };
    }
  };

  /**
   * Вход по логину и паролю на новом устройстве или после переустановки.
   */
  const signIn = async (login: string, password: string): Promise<AuthResult> => {
    const loginErr = validateLogin(login);
    if (loginErr) return { success: false, error: loginErr };

    const passErr = validatePassword(password);
    if (passErr) return { success: false, error: passErr };

    const email = loginToEmail(login);

    if (!isSupabaseConfigured) {
      // Автономный режим: вход через локальный SQLite сервер с fallback на localStorage
      const { data } = await localProfileApi.loginAccount({
        login: login.trim(),
        password,
      });
      if (!data.ok) {
        return { success: false, error: data.error || "Неверный логин или пароль" };
      }
      const localUser: any = data.user || {
        id: `user_${login.trim().toLowerCase()}`,
        is_anonymous: false,
        email,
        user_metadata: { login: login.trim() },
      };
      setUser(localUser);
      safeLocalStorage.setJSON("crime_city_auth_user", localUser);
      if (data.sessionToken) {
        setSession({ access_token: data.sessionToken, user: localUser } as unknown as Session);
      }
      if (data.profile) {
        persistSyncedLocalProfile(localUser.id, data.profile);
      }
      return { success: true };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        const errorMsg =
          error.message === "Invalid login credentials"
            ? "Неверный логин или пароль"
            : error.message;
        return { success: false, error: errorMsg };
      }

      if (data?.session) {
        setSession(data.session);
        setUser(data.session.user);
        safeLocalStorage.setJSON("crime_city_auth_user", data.session.user);
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Ошибка входа в аккаунт" };
    }
  };

  const recoverAccount = async (
    identifier: string,
    recoveryKey: string,
    newPassword?: string
  ): Promise<AuthResult> => {
    const cleanId = identifier.trim();
    const cleanKey = recoveryKey.trim();
    if (!cleanId) return { success: false, error: "Укажите логин, позывной или ID агента" };
    if (!cleanKey) return { success: false, error: "Введите резервный ключ доступа" };
    if (newPassword && newPassword.length < 6) {
      return { success: false, error: "Новый пароль должен содержать не менее 6 символов" };
    }

    if (isSupabaseConfigured) {
      return {
        success: false,
        error: "Восстановление по локальному резервному ключу доступно в автономном серверном режиме",
      };
    }

    const { data } = await localProfileApi.recoverAccount({
      identifier: cleanId,
      recoveryKey: cleanKey,
      newPassword: newPassword || undefined,
    });

    if (!data.ok || !data.user) {
      return { success: false, error: data.error || "Неверный идентификатор или резервный ключ доступа" };
    }

    const recoveredUser = data.user as unknown as User;
    setUser(recoveredUser);
    safeLocalStorage.setJSON("crime_city_auth_user", recoveredUser);
    if (data.sessionToken) {
      setSession({ access_token: data.sessionToken, user: recoveredUser } as unknown as Session);
    }
    if (data.profile) {
      persistSyncedLocalProfile(recoveredUser.id, data.profile);
    }
    return { success: true };
  };

  const signOut = async () => {
    setIsLoading(true);
    try {
      await supabase.auth.signOut();
      if (!isSupabaseConfigured) {
        setStoredLocalSessionToken(null);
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
    setIsLoading(true);
    try {
      if (isSupabaseConfigured && user?.id) {
        let deletedViaRpc = false;
        try {
          const { error: rpcError } = await (supabase as any).rpc("delete_user_account");
          if (!rpcError) {
            deletedViaRpc = true;
          }
        } catch {
          // Фолбэк на клиентскую очистку профиля и метаданных
        }

        if (!deletedViaRpc) {
          try {
            await supabase.from("profiles").delete().eq("id", user.id);
          } catch {
            // Игнорируем ошибку RLS/сети при фолбэке
          }
          try {
            await supabase.auth.updateUser({
              data: { login: null, agent_name: null, deleted: true },
            });
          } catch {
            // Игнорируем ошибку обновления метаданных
          }
        }

        await supabase.auth.signOut();
      } else {
        await localProfileApi.deleteAccount(user?.id);
      }

      setSession(null);
      setUser(null);
      clearLocalAppData({ includeProfileKeys: true });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Ошибка удаления аккаунта" };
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
