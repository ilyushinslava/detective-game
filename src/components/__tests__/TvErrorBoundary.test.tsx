// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent, cleanup } from "@testing-library/react";
import { TvErrorBoundary } from "../TvErrorBoundary";

const insert = vi.hoisted(() => vi.fn().mockResolvedValue({ error: null }));
vi.mock("../../lib/supabase", () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: { getSession: async () => ({ data: { session: null } }) },
    from: () => ({ insert }),
  },
}));

const BuggyComponent: React.FC<{ shouldThrow?: boolean; errorMessage?: string }> = ({
  shouldThrow = true,
  errorMessage = "Тестовый сбой рендера",
}) => {
  if (shouldThrow) {
    throw new Error(errorMessage);
  }
  return <div data-testid="buggy-ok">Работает штатно</div>;
};

describe("TvErrorBoundary (Защита от белого экрана смерти)", () => {
  let originalLocation: Location;
  let originalError: typeof console.error;

  beforeEach(() => {
    vi.useFakeTimers();
    originalError = console.error;
    console.error = vi.fn(); // Подавляем вывод React ErrorBoundary в консоль тестов

    originalLocation = window.location;
    // @ts-ignore
    delete window.location;
    // @ts-ignore
    window.location = {
      reload: vi.fn(),
      href: "http://localhost:5173",
      search: "",
    };
  });

  it("отправляет только по нажатию, без текста ошибки", async () => {
    insert.mockClear();
    render(<TvErrorBoundary><BuggyComponent errorMessage="private-token" /></TvErrorBoundary>);
    expect(insert).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Отправить отчёт/i })); });
    expect(insert).toHaveBeenCalledOnce();
    expect(JSON.stringify(insert.mock.calls)).not.toContain("private-token");
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    console.error = originalError;
    window.location = originalLocation;
  });

  it("рендерит дочерние компоненты в штатном режиме без ошибок", () => {
    render(
      <TvErrorBoundary>
        <BuggyComponent shouldThrow={false} />
      </TvErrorBoundary>
    );

    expect(screen.getByTestId("buggy-ok").textContent).toContain("Работает штатно");
    expect(screen.queryByText(/КРИТИЧЕСКАЯ ОШИБКА СИСТЕМЫ/i)).toBeNull();
  });

  it("перехватывает ошибку рендера и отображает кинематографичный экран сбоя", () => {
    render(
      <TvErrorBoundary>
        <BuggyComponent shouldThrow={true} errorMessage="Критический сбой игрового поля" />
      </TvErrorBoundary>
    );

    // Заголовок ошибки
    expect(screen.getByText("КРИТИЧЕСКАЯ ОШИБКА СИСТЕМЫ")).toBeDefined();
    // Безопасное пользовательское сообщение вместо сырого error.message
    expect(screen.getByText(/Произошёл внутренний сбой приложения/i)).toBeDefined();
    expect(screen.queryByText("Критический сбой игрового поля")).toBeNull();
    // Начальный отсчет 5 секунд
    expect(screen.getByText(/АВТОМАТИЧЕСКАЯ ПЕРЕЗАГРУЗКА ЧЕРЕЗ/i)).toBeDefined();
    expect(screen.getByText("5")).toBeDefined();
  });

  it("уменьшает таймер обратного отсчета каждую секунду и вызывает window.location.reload() по истечении", () => {
    render(
      <TvErrorBoundary autoReloadSeconds={3}>
        <BuggyComponent shouldThrow={true} />
      </TvErrorBoundary>
    );

    expect(screen.getByText("3")).toBeDefined();
    expect(window.location.reload).not.toHaveBeenCalled();

    // 1 секунда
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("2")).toBeDefined();
    expect(window.location.reload).not.toHaveBeenCalled();

    // 2 секунда
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText("1")).toBeDefined();
    expect(window.location.reload).not.toHaveBeenCalled();

    // 3 секунда -> срабатывает перезагрузка
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it("вызывает немедленную перезагрузку по клику на кнопку 'ПЕРЕЗАГРУЗИТЬ СЕЙЧАС'", () => {
    render(
      <TvErrorBoundary autoReloadSeconds={5}>
        <BuggyComponent shouldThrow={true} />
      </TvErrorBoundary>
    );

    const reloadBtn = screen.getByRole("button", { name: /ПЕРЕЗАГРУЗИТЬ СЕЙЧАС/i });
    expect(reloadBtn).toBeDefined();

    fireEvent.click(reloadBtn);
    expect(window.location.reload).toHaveBeenCalledTimes(1);
  });

  it("останавливает таймер при размонтировании компонента", () => {
    const { unmount } = render(
      <TvErrorBoundary autoReloadSeconds={5}>
        <BuggyComponent shouldThrow={true} />
      </TvErrorBoundary>
    );

    unmount();

    act(() => {
      vi.advanceTimersByTime(10000);
    });

    expect(window.location.reload).not.toHaveBeenCalled();
  });
});
