// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { RecoveryKeyView } from "../RecoveryKeyView";

describe("RecoveryKeyView", () => {
  const mockOnComplete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("рендерит перфокарту с переданным секретным ключом", () => {
    render(
      <RecoveryKeyView
        recoveryKey="INQR-8X2F-9P4Q-ABCD-EFGH"
        login="agent_inquiry"
        onComplete={mockOnComplete}
      />
    );

    expect(screen.getByText("ПРОФИЛЬ АКТИВИРОВАН")).toBeDefined();
    expect(screen.getByText("Агент: agent_inquiry")).toBeDefined();
    expect(screen.getByText("INQR-8X2F-9P4Q-ABCD-EFGH")).toBeDefined();
    expect(screen.getByText("СКОПИРОВАТЬ КЛЮЧ")).toBeDefined();
  });

  it("копирует ключ при клике на кнопку копирования и показывает фидбэк", async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    });

    render(
      <RecoveryKeyView
        recoveryKey="INQR-8X2F-9P4Q-ABCD-EFGH"
        login="agent_inquiry"
        onComplete={mockOnComplete}
      />
    );

    const copyBtn = screen.getByRole("button", { name: /СКОПИРОВАТЬ КЛЮЧ/i });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("INQR-8X2F-9P4Q-ABCD-EFGH");
      expect(screen.getByText(/КЛЮЧ СКОПИРОВАН В БУФЕР/i)).toBeDefined();
    });
  });

  it.each(["clipboard", "execCommand"])("предлагает ручное копирование при отказе %s", async method => {
    const original = navigator.clipboard;
    const exec = document.execCommand;
    try {
      Object.assign(navigator, { clipboard: method === "clipboard"
        ? { writeText: vi.fn().mockRejectedValue(new Error("denied")) } : undefined });
      document.execCommand = vi.fn(() => false);
      render(<RecoveryKeyView recoveryKey="test" onComplete={mockOnComplete} />);
      fireEvent.click(screen.getByText("СКОПИРОВАТЬ КЛЮЧ"));
      expect((await screen.findByRole("alert")).textContent).toContain("вручную");
      expect(screen.queryByText("КЛЮЧ СКОПИРОВАН В БУФЕР")).toBeNull();
      expect(document.querySelector("textarea")).toBeNull();
    } finally {
      Object.assign(navigator, { clipboard: original });
      document.execCommand = exec;
    }
  });

  it("вызывает onComplete при нажатии кнопки завершения", () => {
    render(
      <RecoveryKeyView
        recoveryKey="INQR-8X2F-9P4Q-ABCD-EFGH"
        onComplete={mockOnComplete}
      />
    );

    const completeBtn = screen.getByRole("button", { name: /В ГЛАВНОЕ МЕНЮ/i });
    fireEvent.click(completeBtn);

    expect(mockOnComplete).toHaveBeenCalledTimes(1);
  });
});
