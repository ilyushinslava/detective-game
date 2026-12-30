// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { FeedbackModal } from "../FeedbackModal";

const supabaseMock = vi.hoisted(() => ({
  isSupabaseConfigured: true,
  from: vi.fn(),
}));

const bugReportMock = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn(async () => true),
  buildBugReportText: vi.fn(() => "BUG_DIAGNOSTICS_TEXT"),
}));

vi.mock("../../../lib/supabase", () => ({
  get isSupabaseConfigured() {
    return supabaseMock.isSupabaseConfigured;
  },
  supabase: {
    from: (...args: unknown[]) => supabaseMock.from(...args),
  },
}));

vi.mock("../../../utils/bugReport", () => ({
  copyTextToClipboard: (...args: unknown[]) => bugReportMock.copyTextToClipboard(...(args as [])),
  buildBugReportText: (...args: unknown[]) => bugReportMock.buildBugReportText(...(args as [])),
}));

vi.mock("../../../contexts/AuthContext", () => ({
  useAuthSafe: () => ({
    user: { id: "test_user_uuid_123" },
    isAnonymous: false,
  }),
}));

vi.mock("../../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
}));

describe("FeedbackModal Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMock.isSupabaseConfigured = true;
    bugReportMock.copyTextToClipboard.mockResolvedValue(true);
  });

  afterEach(() => {
    cleanup();
  });

  it("рендерится корректно при isOpen={true} и показывает заголовок и категории", () => {
    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText("Обратная связь")).toBeDefined();
    expect(screen.getByText("Ошибка")).toBeDefined();
    expect(screen.getByText("Идея")).toBeDefined();
    expect(screen.getByText("Другое")).toBeDefined();
  });

  it("кнопка 'Отправить' заблокирована при пустом тексте сообщения", () => {
    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    const submitBtn = screen.getByRole("button", { name: "Отправить" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  it("кнопка 'Отправить' становится активной при вводе 3 и более символов", () => {
    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    const textarea = screen.getByPlaceholderText("Опишите проблему или предложение...");
    fireEvent.change(textarea, { target: { value: "Тестовая ошибка" } });

    const submitBtn = screen.getByRole("button", { name: "Отправить" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
  });

  it("отправляет фидбэк в Supabase и показывает экран успеха", async () => {
    supabaseMock.from.mockReturnValue({
      insert: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    // Выбираем категорию «Идея»
    fireEvent.click(screen.getByText("Идея"));

    // Вводим текст
    const textarea = screen.getByPlaceholderText("Опишите проблему или предложение...");
    fireEvent.change(textarea, { target: { value: "Было бы круто добавить рейтинговые дуэли 2х2" } });

    // Отправляем
    const submitBtn = screen.getByRole("button", { name: "Отправить" });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText("Сообщение отправлено")).toBeDefined();
    });

    expect(supabaseMock.from).toHaveBeenCalledWith("feedback");
  });

  it("без Supabase не показывает фейковое 'Отправлено', показывает контакт и копирует сообщение и диагностику", async () => {
    supabaseMock.isSupabaseConfigured = false;

    const context = { screen: "HOME", phase: "LOBBY", roomId: "1234" };
    render(<FeedbackModal isOpen={true} onClose={vi.fn()} bugReportContext={context} />);

    expect(screen.getByText("sambody003@mail.ru")).toBeDefined();
    const copyBtn = screen.getByRole("button", { name: "Скопировать сообщение" }) as HTMLButtonElement;
    expect(copyBtn.disabled).toBe(true);

    const textarea = screen.getByPlaceholderText("Опишите проблему или предложение...");
    fireEvent.change(textarea, { target: { value: "Проблема с подключением" } });
    expect(copyBtn.disabled).toBe(false);

    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Скопировано" })).toBeDefined();
    });

    expect(supabaseMock.from).not.toHaveBeenCalled();
    expect(screen.queryByText("Сообщение отправлено")).toBeNull();
    expect(bugReportMock.copyTextToClipboard).toHaveBeenCalledWith(
      expect.stringContaining("Проблема с подключением")
    );

    fireEvent.click(screen.getByRole("button", { name: "Сообщить о баге" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Диагностика скопирована" })).toBeDefined();
    });
    expect(bugReportMock.buildBugReportText).toHaveBeenCalledWith(context);
    expect(bugReportMock.copyTextToClipboard).toHaveBeenCalledWith("BUG_DIAGNOSTICS_TEXT");
  });

  it("вызывает onClose при клике на 'Отмена'", () => {
    const onClose = vi.fn();
    render(<FeedbackModal isOpen={true} onClose={onClose} />);

    fireEvent.click(screen.getByText("Отмена"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("отображает уведомление о передаче технических данных под кнопкой отправки", () => {
    render(<FeedbackModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText(/ID профиля, версия игры, браузер и размер экрана/i)).toBeDefined();
  });
});
