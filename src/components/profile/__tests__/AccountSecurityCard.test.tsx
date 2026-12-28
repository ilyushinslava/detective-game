// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";
import { AccountSecurityCard } from "../AccountSecurityCard";
import * as supabaseModule from "../../../lib/supabase";

vi.mock("../../../lib/supabase", () => ({
  isSupabaseConfigured: true,
}));

describe("AccountSecurityCard", () => {
  afterEach(() => {
    cleanup();
  });

  const defaultTranslations = {
    accountSecured: "АККАУНТ ЗАЩИЩЕН",
    saveProgress: "СОХРАНЕНИЕ ПРОГРЕССА",
    loginLink: "Уже есть аккаунт? Войти",
    saveWarning: "Предупреждение",
    uniqueLogin: "Уникальный Логин",
    password: "Пароль",
    protectAccount: "СОЗДАТЬ ПРОФИЛЬ",
    saving: "Сохранение...",
  };

  it("рендерит карточку призыва с заголовком и текстом призыва для анонимного профиля", () => {
    vi.spyOn(supabaseModule, "isSupabaseConfigured", "get").mockReturnValue(true);
    render(
      <AccountSecurityCard
        isAnonymous={true}
        isAccountProtectedSuccess={false}
        onOpenAuthModal={vi.fn()}
        translations={defaultTranslations}
      />
    );

    expect(screen.getByText("СОХРАНЕНИЕ ПРОГРЕССА")).toBeDefined();
    expect(
      screen.getByText("Создайте профиль, чтобы навсегда сохранить текущий рейтинг, статистику и монеты.")
    ).toBeDefined();
  });

  it("не выводит разработческий жаргон Supabase/SQLite при isSupabaseConfigured === true", () => {
    vi.spyOn(supabaseModule, "isSupabaseConfigured", "get").mockReturnValue(true);
    render(
      <AccountSecurityCard
        isAnonymous={true}
        isAccountProtectedSuccess={false}
        onOpenAuthModal={vi.fn()}
        translations={defaultTranslations}
      />
    );

    expect(screen.queryByText(/Supabase/i)).toBeNull();
    expect(screen.queryByText(/SQLite/i)).toBeNull();
  });

  it("показывает понятное описание локального сохранения без жаргона и сохраняет кнопку создания профиля при isSupabaseConfigured === false", () => {
    vi.spyOn(supabaseModule, "isSupabaseConfigured", "get").mockReturnValue(false);
    const mockOpen = vi.fn();
    render(
      <AccountSecurityCard
        isAnonymous={true}
        isAccountProtectedSuccess={false}
        onOpenAuthModal={mockOpen}
        translations={defaultTranslations}
      />
    );

    expect(screen.queryByText(/SQLite/i)).toBeNull();
    expect(screen.getByText("Профиль сохранён на сервере")).toBeDefined();
    const btn = screen.getByRole("button", { name: /СОЗДАТЬ ПРОФИЛЬ \/ ВОЙТИ/i });
    expect(btn).toBeDefined();
    fireEvent.click(btn);
    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it("рендерит полноразмерную кнопку 'СОЗДАТЬ ПРОФИЛЬ / ВОЙТИ' (w-full) и вызывает onOpenAuthModal при клике", () => {
    vi.spyOn(supabaseModule, "isSupabaseConfigured", "get").mockReturnValue(true);
    const mockOpen = vi.fn();
    render(
      <AccountSecurityCard
        isAnonymous={true}
        isAccountProtectedSuccess={false}
        onOpenAuthModal={mockOpen}
        translations={defaultTranslations}
      />
    );

    const btn = screen.getByRole("button", { name: /СОЗДАТЬ ПРОФИЛЬ \/ ВОЙТИ/i });
    expect(btn).toBeDefined();
    expect(btn.className).toContain("w-full");

    fireEvent.click(btn);
    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it("не содержит встроенных инпутов логина и пароля внутри карточки", () => {
    render(
      <AccountSecurityCard
        isAnonymous={true}
        isAccountProtectedSuccess={false}
        onOpenAuthModal={vi.fn()}
        translations={defaultTranslations}
      />
    );

    expect(screen.queryByPlaceholderText("agent_77")).toBeNull();
    expect(screen.queryByPlaceholderText("••••••••")).toBeNull();
  });

  it("после привязки показывает только статус синхронизации", () => {
    vi.spyOn(supabaseModule, "isSupabaseConfigured", "get").mockReturnValue(true);
    render(
      <AccountSecurityCard
        isAnonymous={false}
        isAccountProtectedSuccess={true}
        onOpenAuthModal={vi.fn()}
        translations={defaultTranslations}
      />
    );

    expect(screen.getByText("Облачная синхронизация активна")).toBeDefined();
    expect(screen.queryByText("АККАУНТ ЗАЩИЩЕН")).toBeNull();
    expect(screen.queryByText("СОХРАНЕНИЕ ПРОГРЕССА")).toBeNull();
  });
});
