// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";
import { AuthModal } from "../AuthModal";

const mockSignIn = vi.fn();
const mockLinkAccount = vi.fn();

vi.mock("../../../contexts/AuthContext", async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    useAuthSafe: () => ({
      signIn: mockSignIn,
      linkAccount: mockLinkAccount,
      isAnonymous: true,
      storageMode: "local_device",
    }),
  };
});

describe("AuthModal", () => {
  const mockOnClose = vi.fn();
  const mockOnSuccess = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("рендерит поля ввода и переключатель режимов", () => {
    render(<AuthModal isOpen={true} onClose={mockOnClose} onSuccess={mockOnSuccess} />);

    expect(screen.getByText("Создать профиль")).toBeDefined();
    expect(screen.getByText("Гостевой профиль сохранён на устройстве")).toBeDefined();
    expect(screen.getByText("Вход")).toBeDefined();
    expect(screen.getByPlaceholderText("agent_77")).toBeDefined();
    expect(screen.getByPlaceholderText("••••••••")).toBeDefined();
  });

  it("на вкладке CREATE_PROFILE отображает предзаполненное readOnly поле с позывным игрока", () => {
    render(
      <AuthModal
        isOpen={true}
        initialTab="CREATE_PROFILE"
        currentCallsign="Агент Спектр"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    expect(screen.getByText(/ПОЗЫВНОЙ \/ ИМЯ/i)).toBeDefined();
    const callsignInput = screen.getByLabelText(/ПОЗЫВНОЙ \/ ИМЯ/i) as HTMLInputElement;
    expect(callsignInput.value).toBe("Агент Спектр");
    expect(callsignInput.readOnly).toBe(true);
    expect(callsignInput.disabled).toBe(true);
  });

  it("переключает видимость пароля при нажатии на иконку глаза", () => {
    render(<AuthModal isOpen={true} onClose={mockOnClose} onSuccess={mockOnSuccess} />);

    const passwordInput = screen.getByPlaceholderText("••••••••") as HTMLInputElement;
    expect(passwordInput.type).toBe("password");

    const eyeButton = screen.getByTitle("Показать пароль");
    fireEvent.click(eyeButton);
    expect(passwordInput.type).toBe("text");

    const eyeOffButton = screen.getByTitle("Скрыть пароль");
    fireEvent.click(eyeOffButton);
    expect(passwordInput.type).toBe("password");
  });

  it("в режиме CREATE_PROFILE вызывает linkAccount и переключается на экран RecoveryKeyView", async () => {
    mockLinkAccount.mockResolvedValueOnce({ success: true, recoveryKey: "INQR-AAAA-BBBB-CCCC-DDDD" });

    render(
      <AuthModal
        isOpen={true}
        initialTab="CREATE_PROFILE"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    const loginInput = screen.getByPlaceholderText("agent_77");
    const passInput = screen.getByPlaceholderText("••••••••");
    const submitBtn = screen.getByRole("button", { name: /СОХРАНИТЬ И АКТИВИРОВАТЬ/i });

    fireEvent.change(loginInput, { target: { value: "agent_shadow" } });
    fireEvent.change(passInput, { target: { value: "password777" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockLinkAccount).toHaveBeenCalledWith("agent_shadow", "password777");
      expect(localStorage.getItem("noir_recovery_key")).toBeNull();
      expect(localStorage.getItem("noir_recovery_key_agent_shadow")).toBeNull();
      expect(screen.getByText("ПРОФИЛЬ АКТИВИРОВАН")).toBeDefined();
      expect(screen.getByText(/РЕЗЕРВНЫЙ КЛЮЧ ДОСТУПА/i)).toBeDefined();
    });
  });

  it("в режиме SIGN_IN вызывает signIn и закрывает модалку при успехе", async () => {
    mockSignIn.mockResolvedValueOnce({ success: true });

    render(
      <AuthModal
        isOpen={true}
        initialTab="SIGN_IN"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    const loginInput = screen.getByPlaceholderText("agent_77");
    const passInput = screen.getByPlaceholderText("••••••••");
    const submitBtn = screen.getByRole("button", { name: "Войти" });

    fireEvent.change(loginInput, { target: { value: "agent_existing" } });
    fireEvent.change(passInput, { target: { value: "password777" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith("agent_existing", "password777");
      expect(mockOnSuccess).toHaveBeenCalled();
      expect(mockOnClose).toHaveBeenCalled();
    });
  });

  it("при ошибке валидации выводит сообщение без обрезки текста (whitespace-normal break-words) и без truncate", async () => {
    mockSignIn.mockResolvedValueOnce({ success: false, error: "Логин содержит недопустимые символы или слишком длинный для системы" });

    render(
      <AuthModal
        isOpen={true}
        initialTab="SIGN_IN"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    const loginInput = screen.getByPlaceholderText("agent_77");
    const passInput = screen.getByPlaceholderText("••••••••");
    fireEvent.change(loginInput, { target: { value: "invalid_user" } });
    fireEvent.change(passInput, { target: { value: "validpass123" } });

    const submitBtn = screen.getByRole("button", { name: "Войти" });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const errorMsg = screen.getByText("Логин содержит недопустимые символы или слишком длинный для системы");
      expect(errorMsg).toBeDefined();
      expect(errorMsg.className).toContain("whitespace-normal");
      expect(errorMsg.className).toContain("break-words");
      expect(errorMsg.className).not.toContain("truncate");
    });
  });

  it("при повторном открытии снова требует явное согласие", () => {
    const modal = (isOpen: boolean) => <AuthModal isOpen={isOpen} onClose={mockOnClose} onSuccess={mockOnSuccess} />;
    const { rerender } = render(modal(true));
    fireEvent.click(screen.getByRole("checkbox"));
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
    rerender(modal(false));
    rerender(modal(true));
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });

  it("блокирует отправку при снятии согласия с Пользовательским соглашением и Политикой конфиденциальности", () => {
    render(
      <AuthModal
        isOpen={true}
        initialTab="CREATE_PROFILE"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);

    fireEvent.change(screen.getByPlaceholderText("agent_77"), { target: { value: "agent_shadow" } });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), { target: { value: "password777" } });
    fireEvent.click(screen.getByRole("button", { name: /СОХРАНИТЬ И АКТИВИРОВАТЬ/i }));

    expect(mockLinkAccount).not.toHaveBeenCalled();
    expect(screen.getByText(/Примите Пользовательское соглашение/i)).toBeDefined();
  });

  it("в режиме восстановления по ключу разрешает ввод 24-символьного ключа INQR-XXXX-XXXX-XXXX-XXXX", () => {
    render(
      <AuthModal
        isOpen={true}
        initialTab="SIGN_IN"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Восстановить по резервному ключу" }));
    const keyInput = screen.getByLabelText(/РЕЗЕРВНЫЙ КЛЮЧ ДОСТУПА/i) as HTMLInputElement;
    expect(keyInput.maxLength).toBe(24);
    expect(keyInput.placeholder).toBe("INQR-XXXX-XXXX-XXXX-XXXX");

    const fullKey = "INQR-2345-ABCD-EFGH-JKLM";
    fireEvent.change(keyInput, { target: { value: fullKey } });
    expect(keyInput.value).toBe(fullKey);
    expect(keyInput.value.length).toBe(24);
  });

  it("рендерит LegalModal за пределами диалога AuthModal через portal с z-index выше и закрывает по Escape только LegalModal", async () => {
    render(
      <AuthModal
        isOpen={true}
        initialTab="SIGN_IN"
        onClose={mockOnClose}
        onSuccess={mockOnSuccess}
      />
    );

    const authDialog = screen.getByText("ВХОД В АККАУНТ").closest('[role="dialog"]') as HTMLElement;
    const authOverlay = authDialog.parentElement as HTMLElement;
    expect(authOverlay.parentElement).toBe(document.body);
    expect(authOverlay.className).toContain("z-[70]");

    fireEvent.click(screen.getByRole("button", { name: "Пользовательским соглашением" }));

    const legalHeading = screen.getByRole("heading", { name: "Правовая информация" });
    const legalDialog = legalHeading.closest('[role="dialog"]') as HTMLElement;
    const legalOverlay = legalDialog.parentElement as HTMLElement;

    expect(authDialog.contains(legalDialog)).toBe(false);
    expect(legalOverlay.parentElement).toBe(document.body);
    expect(legalOverlay.className).toContain("z-[75]");

    // Первый Escape закрывает только LegalModal
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Правовая информация" })).toBeNull();
    });
    expect(mockOnClose).not.toHaveBeenCalled();
    expect(screen.getByText("ВХОД В АККАУНТ")).toBeDefined();

    // Второй Escape закрывает AuthModal
    fireEvent.keyDown(window, { key: "Escape" });
    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });
});
