// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import React from "react";
import { LegalModal } from "../LegalModal";

vi.mock("../../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

describe("LegalModal Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("рендерится корректно при isOpen={true} со всеми обязательными разделами и вкладками", () => {
    render(<LegalModal isOpen={true} onClose={vi.fn()} />);

    expect(screen.getByText("Правовая информация")).toBeDefined();
    expect(screen.getAllByText("16+").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/1\. Вымышленность событий и персонажей/i)).toBeDefined();
    expect(screen.getByText(/2\. Внутриигровая валюта и статус проекта/i)).toBeDefined();
    expect(screen.getByText(/3\. Ограничение ответственности/i)).toBeDefined();

    // Вкладка Приватность
    fireEvent.click(screen.getByRole("tab", { name: "Приватность" }));
    expect(screen.getByText(/localStorage и sessionStorage/i)).toBeDefined();
    expect(screen.getByText(/user_id/i)).toBeDefined();
    expect(screen.getByText(/userAgent/i)).toBeDefined();

    const privacyLink = screen.getByTestId("legal-privacy-page-link") as HTMLAnchorElement;
    const deleteLink = screen.getByTestId("legal-delete-account-page-link") as HTMLAnchorElement;
    expect(privacyLink.getAttribute("href")).toMatch(/privacy\.html$/);
    expect(deleteLink.getAttribute("href")).toMatch(/delete-account\.html$/);
    expect(privacyLink.getAttribute("target")).toBe("_blank");
    expect(deleteLink.getAttribute("target")).toBe("_blank");

    // Вкладка Лицензии
    fireEvent.click(screen.getByRole("tab", { name: "Лицензии" }));
    expect(screen.getByText(/Pixabay Content License/i)).toBeDefined();
    expect(screen.getByText(/SIL Open Font License/i)).toBeDefined();
  });

  it("вызывает onClose при клике на кнопку 'Понятно'", () => {
    const onClose = vi.fn();
    render(<LegalModal isOpen={true} onClose={onClose} />);

    const button = screen.getByRole("button", { name: "Понятно" });
    fireEvent.click(button);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
