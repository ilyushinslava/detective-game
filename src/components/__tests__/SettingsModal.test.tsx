// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import { MainMenu } from "../MainMenu";

const { mockToggleSfx, mockToggleAmbient, mockSetHapticsEnabled, mockToggleMusic, mockSetMusicVolume } = vi.hoisted(() => ({
  mockToggleSfx: vi.fn(() => false),
  mockToggleAmbient: vi.fn(() => true),
  mockSetHapticsEnabled: vi.fn(),
  mockToggleMusic: vi.fn(() => false),
  mockSetMusicVolume: vi.fn((v: number) => v),
}));

vi.mock("../../utils/audio", () => ({
  soundManager: {
    getSfxEnabled: vi.fn(() => true),
    getAmbientEnabled: vi.fn(() => false),
    toggleSfx: mockToggleSfx,
    toggleAmbient: mockToggleAmbient,
    play: vi.fn(),
  },
}));

vi.mock("../../utils/musicManager", () => ({
  musicManager: {
    getEnabled: vi.fn(() => true),
    getVolume: vi.fn(() => 0.35),
    toggle: mockToggleMusic,
    setVolume: mockSetMusicVolume,
    subscribe: vi.fn(() => () => {}),
  },
}));

vi.mock("../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
  setHapticsEnabled: mockSetHapticsEnabled,
}));

vi.mock("../../utils/partyPeer", () => ({
  partyService: {
    fetchPublicRooms: vi.fn().mockResolvedValue([]),
    connect: vi.fn(),
    disconnect: vi.fn(),
    isGatewayWaking: false,
    subscribe: vi.fn(() => () => {}),
  },
}));

vi.mock("../../i18n/context", async () => {
  const { ru } = await import("../../i18n/ru");
  return {
    useTranslation: () => ({
      t: {
        ...ru,
        gameplay: ru.gameplay,
        settings: {
          ...ru.settings,
          title: "SETTINGS",
          sfx: "SFX",
          sfxDesc: "Sound effects",
          ambient: "AMBIENT",
          ambientDesc: "Atmospheric soundtrack",
          haptics: "HAPTICS",
          hapticsDesc: "Vibration feedback",
          close: "CLOSE"
        },
        nav: { hq: "HQ", tables: "TABLES", profile: "PROFILE" },
        modes: {},
        menu: {
          title: "Title",
          subtitle: "Subtitle",
          desc: "Desc",
          resume: "Resume",
          quickPlay: "Quick Play",
          searching: "Searching",
          soloCases: "Solo",
          soloDesc: "Solo desc",
          localDuel: "Local",
          localDesc: "Local desc",
          tvMode: "TV Mode",
          onlineOps: "Online",
          onlineDesc: "Online desc",
          rulebook: "Rules",
          rulebookDesc: "Rules desc",
          tutorial: "Tutorial",
          tutorialDesc: "Tutorial desc"
        }
      },
      lang: "ru",
      setLang: vi.fn()
    })
  };
});

describe("SettingsModal (MainMenu)", () => {
  const mockProfile = {
    id: "1",
    nickname: "Agent",
    avatar: "A",
    level: 1,
    xp: 0,
    cash: 1000,
    chips: 0,
    rank: "Agent",
    stats: { wins: 0, losses: 0 }
  };

  const defaultProps = {
    profile: mockProfile,
    activeTab: "LOBBY" as const,
    onTabChange: vi.fn(),
    onStartGame: vi.fn(),
    hasActiveGame: false,
    onResumeGame: vi.fn(),
    onOpenRules: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("открывает окно настроек при клике по иконке настроек в шапке", () => {
    render(<MainMenu {...defaultProps} />);
    const settingsBtn = screen.getAllByRole("button", { name: "Настройки" })[0];
    

    fireEvent.click(settingsBtn);
    
    expect(screen.getByText("SETTINGS")).toBeDefined();
  });

  it("переключает эффекты и фоновую музыку независимо, а также меняет громкость музыки", () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Настройки" })[0]);
    expect(screen.queryByText("AMBIENT")).toBeNull();

    const sfxSwitch = screen.getByRole("switch", { name: "SFX" });
    const musicSwitch = screen.getByRole("switch", { name: "Фоновая музыка" });
    const volumeSlider = screen.getByRole("slider", { name: "Громкость музыки" });

    fireEvent.click(sfxSwitch);
    expect(mockToggleSfx).toHaveBeenCalledOnce();
    expect(mockToggleMusic).not.toHaveBeenCalled();
    expect(mockToggleAmbient).not.toHaveBeenCalled();

    fireEvent.click(musicSwitch);
    expect(mockToggleMusic).toHaveBeenCalledOnce();

    fireEvent.change(volumeSlider, { target: { value: "60" } });
    expect(mockSetMusicVolume).toHaveBeenCalledWith(0.6);
  });

  it("переключает тактильную отдачу (Haptics)", () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Настройки" })[0]);
    fireEvent.click(screen.getByRole("switch", { name: "HAPTICS" }));
    expect(mockSetHapticsEnabled).toHaveBeenCalled();
  });

  it("закрывает окно настроек по кнопке закрытия", async () => {
    render(<MainMenu {...defaultProps} />);
    const settingsBtn = screen.getAllByRole("button", { name: "Настройки" })[0];
    fireEvent.click(settingsBtn);
    
    expect(screen.getByText("SETTINGS")).toBeDefined();

    const closeBtn = screen.getByText("CLOSE");
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText("SETTINGS")).toBeNull();
    });
  });

  it("отображает блок с версией и кнопками 'Отзыв' и 'Инфо'", () => {
    render(<MainMenu {...defaultProps} />);
    const settingsBtn = screen.getAllByRole("button", { name: "Настройки" })[0];
    fireEvent.click(settingsBtn);

    expect(screen.getByText("Отзыв")).toBeDefined();
    expect(screen.getByText("Инфо")).toBeDefined();
    expect(screen.getByText(/v1\.0\.1/i)).toBeDefined();

    const privacyLink = screen.getByTestId("settings-privacy-link") as HTMLAnchorElement;
    const termsLink = screen.getByTestId("settings-terms-link") as HTMLAnchorElement;
    expect(privacyLink.getAttribute("href")).toMatch(/privacy\.html$/);
    expect(termsLink.getAttribute("href")).toMatch(/terms\.html$/);
    expect(privacyLink.getAttribute("target")).toBe("_blank");
    expect(termsLink.getAttribute("target")).toBe("_blank");
    expect(privacyLink.getAttribute("rel")).toContain("noopener");
    expect(termsLink.getAttribute("rel")).toContain("noopener");

    // Открытие модалки правовой информации
    fireEvent.click(screen.getByText("Инфо"));
    expect(screen.getByRole("heading", { name: "Правовая информация" })).toBeDefined();
  });

  it("сбрасывает локальные данные при двухшаговом подтверждении", async () => {
    localStorage.setItem("noir_recovery_key", "TEST-KEY");
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Настройки" })[0]);

    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    expect(screen.getByText("Очистить данные на устройстве?")).toBeDefined();

    const resetButtons = screen.getAllByRole("button", { name: "Сбросить" });
    fireEvent.click(resetButtons[resetButtons.length - 1]);
    expect(localStorage.getItem("noir_recovery_key")).toBeNull();
    expect(await screen.findByText("Данные на устройстве очищены")).toBeDefined();
  });

  it("открывает FeedbackModal поверх SettingsModal через portal и закрывает по Escape только FeedbackModal", async () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Настройки" })[0]);
    const settingsDialog = screen.getByText("SETTINGS").closest('[role="dialog"]') as HTMLElement;
    const settingsOverlay = settingsDialog.parentElement as HTMLElement;
    expect(settingsOverlay.className).toContain("z-popover");

    fireEvent.click(screen.getByText("Отзыв"));
    const feedbackDialog = screen.getByText("Обратная связь").closest('[role="dialog"]') as HTMLElement;
    const feedbackOverlay = feedbackDialog.parentElement as HTMLElement;

    expect(settingsDialog.contains(feedbackDialog)).toBe(false);
    expect(feedbackOverlay.parentElement).toBe(document.body);
    expect(feedbackOverlay.className).toContain("z-[70]");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByText("Обратная связь")).toBeNull();
    });
    expect(screen.getByText("SETTINGS")).toBeDefined();
  });

  it("открывает LegalModal поверх SettingsModal через portal с z-index выше z-popover и закрывает по Escape только LegalModal", async () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Настройки" })[0]);
    const settingsDialog = screen.getByText("SETTINGS").closest('[role="dialog"]') as HTMLElement;

    fireEvent.click(screen.getByText("Инфо"));
    const legalDialog = screen.getByRole("heading", { name: "Правовая информация" }).closest('[role="dialog"]') as HTMLElement;
    const legalOverlay = legalDialog.parentElement as HTMLElement;

    expect(settingsDialog.contains(legalDialog)).toBe(false);
    expect(legalOverlay.parentElement).toBe(document.body);
    expect(legalOverlay.className).toContain("z-[75]");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Правовая информация" })).toBeNull();
    });
    expect(screen.getByText("SETTINGS")).toBeDefined();
  });

  it("открывает AuthModal поверх SettingsModal через portal и закрывает по Escape только AuthModal", async () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Настройки" })[0]);
    const settingsDialog = screen.getByText("SETTINGS").closest('[role="dialog"]') as HTMLElement;

    fireEvent.click(within(settingsDialog).getByRole("button", { name: "Войти" }));
    const authDialog = screen.getByText("ВХОД В АККАУНТ").closest('[role="dialog"]') as HTMLElement;
    const authOverlay = authDialog.parentElement as HTMLElement;

    expect(settingsDialog.contains(authDialog)).toBe(false);
    expect(authOverlay.parentElement).toBe(document.body);
    expect(authOverlay.className).toContain("z-[70]");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByText("ВХОД В АККАУНТ")).toBeNull();
    });
    expect(screen.getByText("SETTINGS")).toBeDefined();
  });
});
