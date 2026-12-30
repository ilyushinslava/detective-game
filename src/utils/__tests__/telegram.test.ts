// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NEO_NOIR_TELEGRAM_COLOR,
  bindTelegramBackButton,
  getTelegramCallsignHint,
  getTelegramUser,
  initTelegramWebApp,
  isTelegramWebApp,
  resetTelegramAdapterForTests,
  setTelegramClosingConfirmation,
  triggerTelegramHaptic,
  type TelegramWebApp,
} from "../telegram";

function createMockWebApp(overrides: Partial<TelegramWebApp> = {}): TelegramWebApp {
  return {
    initData: "query_id=AAHdF6IQAAAAAN0XohDhrOrc&user=%7B%22id%22%3A42%7D",
    platform: "ios",
    initDataUnsafe: {
      user: {
        id: 42,
        username: "detective_noir",
        first_name: "Slava",
        last_name: "Ilyushin",
        language_code: "ru",
      },
    },
    ready: vi.fn(),
    expand: vi.fn(),
    setHeaderColor: vi.fn(),
    setBackgroundColor: vi.fn(),
    enableClosingConfirmation: vi.fn(),
    disableClosingConfirmation: vi.fn(),
    BackButton: {
      show: vi.fn(),
      hide: vi.fn(),
      onClick: vi.fn(),
      offClick: vi.fn(),
    },
    HapticFeedback: {
      impactOccurred: vi.fn(),
    },
    ...overrides,
  };
}

describe("telegram Mini App adapter", () => {
  beforeEach(() => {
    delete window.Telegram;
    resetTelegramAdapterForTests();
  });

  afterEach(() => {
    delete window.Telegram;
    resetTelegramAdapterForTests();
  });

  describe("вне Telegram (обычный браузер, PWA, Яндекс ТВ)", () => {
    it("работает как полный no-op, если window.Telegram отсутствует", () => {
      expect(isTelegramWebApp()).toBe(false);
      expect(initTelegramWebApp()).toBe(false);
      expect(getTelegramUser()).toBeNull();
      expect(getTelegramCallsignHint()).toBeNull();

      expect(() => setTelegramClosingConfirmation(true)).not.toThrow();
      expect(() => setTelegramClosingConfirmation(false)).not.toThrow();
      expect(() => triggerTelegramHaptic("medium")).not.toThrow();

      const onBack = vi.fn();
      const cleanup = bindTelegramBackButton(true, onBack);
      expect(() => cleanup()).not.toThrow();
      expect(onBack).not.toHaveBeenCalled();
    });

    it("игнорирует заглушку telegram-web-app.js в обычном браузере (platform=unknown, пустой initData)", () => {
      const ready = vi.fn();
      const expand = vi.fn();
      window.Telegram = {
        WebApp: {
          initData: "",
          initDataUnsafe: {},
          platform: "unknown",
          ready,
          expand,
        },
      };

      expect(isTelegramWebApp()).toBe(false);
      expect(initTelegramWebApp()).toBe(false);
      expect(ready).not.toHaveBeenCalled();
      expect(expand).not.toHaveBeenCalled();
      expect(getTelegramUser()).toBeNull();
    });
  });

  describe("внутри Telegram Mini App (с моком Telegram.WebApp)", () => {
    it("инициализирует TMA один раз: ready, expand, Neo-Noir цвета шапки и фона, без авто-блокировки закрытия", () => {
      const mock = createMockWebApp();
      window.Telegram = { WebApp: mock };

      expect(isTelegramWebApp()).toBe(true);
      expect(initTelegramWebApp()).toBe(true);
      expect(initTelegramWebApp()).toBe(true);

      expect(mock.ready).toHaveBeenCalledTimes(1);
      expect(mock.expand).toHaveBeenCalledTimes(1);
      expect(mock.setHeaderColor).toHaveBeenCalledWith(NEO_NOIR_TELEGRAM_COLOR);
      expect(mock.setBackgroundColor).toHaveBeenCalledWith(NEO_NOIR_TELEGRAM_COLOR);
      expect(mock.enableClosingConfirmation).not.toHaveBeenCalled();
    });

    it("включает и отключает подтверждение закрытия без дублирующих вызовов", () => {
      const mock = createMockWebApp();
      window.Telegram = { WebApp: mock };

      setTelegramClosingConfirmation(true);
      setTelegramClosingConfirmation(true);
      expect(mock.enableClosingConfirmation).toHaveBeenCalledTimes(1);

      setTelegramClosingConfirmation(false);
      setTelegramClosingConfirmation(false);
      expect(mock.disableClosingConfirmation).toHaveBeenCalledTimes(1);
    });

    it("подключает и очищает BackButton с передачей callback", () => {
      const mock = createMockWebApp();
      window.Telegram = { WebApp: mock };

      const onBack = vi.fn();
      const cleanup = bindTelegramBackButton(true, onBack);

      expect(mock.BackButton?.show).toHaveBeenCalledTimes(1);
      expect(mock.BackButton?.onClick).toHaveBeenCalledTimes(1);

      const registeredHandler = vi.mocked(mock.BackButton!.onClick!).mock.calls[0][0];
      registeredHandler();
      expect(onBack).toHaveBeenCalledTimes(1);

      cleanup();
      expect(mock.BackButton?.offClick).toHaveBeenCalledWith(registeredHandler);
      expect(mock.BackButton?.hide).toHaveBeenCalledTimes(1);
    });

    it("скрывает BackButton при visible=false", () => {
      const mock = createMockWebApp();
      window.Telegram = { WebApp: mock };

      const cleanup = bindTelegramBackButton(false, vi.fn());
      expect(mock.BackButton?.hide).toHaveBeenCalledTimes(1);
      expect(mock.BackButton?.show).not.toHaveBeenCalled();
      expect(mock.BackButton?.onClick).not.toHaveBeenCalled();
      cleanup();
    });

    it("вызывает HapticFeedback.impactOccurred при наличии поддержки", () => {
      const mock = createMockWebApp();
      window.Telegram = { WebApp: mock };

      triggerTelegramHaptic("heavy");
      expect(mock.HapticFeedback?.impactOccurred).toHaveBeenCalledWith("heavy");
    });

    it("возвращает подсказку пользователя и позывной из username / first_name с фильтрацией", () => {
      const mock = createMockWebApp();
      window.Telegram = { WebApp: mock };

      expect(getTelegramUser()).toEqual({
        id: 42,
        username: "detective_noir",
        firstName: "Slava",
        lastName: "Ilyushin",
        languageCode: "ru",
        suggestedCallsign: "detective_noir",
      });
      expect(getTelegramCallsignHint()).toBe("detective_noir");

      // Если username отсутствует — берём first_name
      window.Telegram = {
        WebApp: createMockWebApp({
          initDataUnsafe: {
            user: { id: 7, first_name: "Агент" },
          },
        }),
      };
      expect(getTelegramCallsignHint()).toBe("Агент");

      // Если имя слишком короткое или недопустимое — подсказка null
      window.Telegram = {
        WebApp: createMockWebApp({
          initDataUnsafe: {
            user: { id: 8, username: "a", first_name: "b" },
          },
        }),
      };
      expect(getTelegramCallsignHint()).toBeNull();
    });

    it("не падает, если методы WebApp выбрасывают исключения в старом клиенте", () => {
      const mock = createMockWebApp({
        setHeaderColor: vi.fn(() => {
          throw new Error("Unsupported in version 6.0");
        }),
        HapticFeedback: {
          impactOccurred: vi.fn(() => {
            throw new Error("Unsupported");
          }),
        },
      });
      window.Telegram = { WebApp: mock };

      expect(() => initTelegramWebApp()).not.toThrow();
      expect(() => triggerTelegramHaptic("light")).not.toThrow();
    });
  });
});
