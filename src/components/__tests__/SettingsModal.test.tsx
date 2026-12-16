// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { MainMenu } from "../MainMenu";

const { mockToggleSfx, mockToggleAmbient, mockSetHapticsEnabled } = vi.hoisted(() => ({
  mockToggleSfx: vi.fn(() => false),
  mockToggleAmbient: vi.fn(() => true),
  mockSetHapticsEnabled: vi.fn(),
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

vi.mock("../../i18n/context", () => ({
  useTranslation: () => ({
    t: {
      settings: {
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
}));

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
    const settingsBtn = screen.getByRole("button", { name: "Настройки" });
    

    fireEvent.click(settingsBtn);
    
    expect(screen.getByText("SETTINGS")).toBeDefined();
  });

  it("переключает только эффекты без запуска фоновой музыки", () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getByRole("button", { name: "Настройки" }));
    expect(screen.queryByText("AMBIENT")).toBeNull();
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(mockToggleSfx).toHaveBeenCalledOnce();
    expect(mockToggleAmbient).not.toHaveBeenCalled();
  });

  it("переключает тактильную отдачу (Haptics)", () => {
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getByRole("button", { name: "Настройки" }));
    fireEvent.click(screen.getAllByRole("switch")[1]);
    expect(mockSetHapticsEnabled).toHaveBeenCalled();
  });

  it("закрывает окно настроек по кнопке закрытия", async () => {
    render(<MainMenu {...defaultProps} />);
    const settingsBtn = screen.getByRole("button", { name: "Настройки" });
    fireEvent.click(settingsBtn);
    
    expect(screen.getByText("SETTINGS")).toBeDefined();

    const closeBtn = screen.getByText("CLOSE");
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByText("SETTINGS")).toBeNull();
    });
  });

  it("отображает блок 'О проекте' с версией и кнопками 'Отзыв' и 'Инфо'", () => {
    render(<MainMenu {...defaultProps} />);
    const settingsBtn = screen.getByRole("button", { name: "Настройки" });
    fireEvent.click(settingsBtn);

    expect(screen.getByText("О проекте")).toBeDefined();
    expect(screen.getByText("Отзыв")).toBeDefined();
    expect(screen.getByText("Инфо")).toBeDefined();
    expect(screen.getByText(/Версия v0\.9\.0/i)).toBeDefined();

    // Открытие модалки правовой информации
    fireEvent.click(screen.getByText("Инфо"));
    expect(screen.getByRole("heading", { name: "Правовая информация" })).toBeDefined();
  });

  it("сбрасывает локальные данные при двухшаговом подтверждении", () => {
    localStorage.setItem("noir_recovery_key", "TEST-KEY");
    render(<MainMenu {...defaultProps} />);
    fireEvent.click(screen.getByRole("button", { name: "Настройки" }));

    fireEvent.click(screen.getByRole("button", { name: "Сбросить локальные данные" }));
    expect(screen.getByText("Очистить кэш и профиль?")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
    expect(localStorage.getItem("noir_recovery_key")).toBeNull();
    expect(screen.getByText("Кэш и данные очищены")).toBeDefined();
  });
});
