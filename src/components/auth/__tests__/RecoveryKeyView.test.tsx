// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";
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
