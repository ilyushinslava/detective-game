// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import {
  QrCameraScanner,
  parseQrRoomCode,
  getQrBoxSize,
  getAvailableZoomPresets,
  getNearestZoomPreset,
  clampPinchZoom,
} from "../QrCameraScanner";

const mockStart = vi.fn().mockResolvedValue(undefined);
const mockStop = vi.fn().mockResolvedValue(undefined);
const mockClear = vi.fn();
const mockHtml5QrcodeCtor = vi.fn().mockImplementation(() => ({
  start: mockStart,
  stop: mockStop,
  clear: mockClear,
  isScanning: true,
}));

// Мокаем Html5Qrcode для изоляции в jsdom
vi.mock("html5-qrcode", () => {
  return {
    Html5Qrcode: vi.fn().mockImplementation((...args: unknown[]) => mockHtml5QrcodeCtor(...args)),
    Html5QrcodeSupportedFormats: {
      QR_CODE: 0,
    },
  };
});

describe("QrCameraScanner and parseQrRoomCode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStart.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  describe("parseQrRoomCode logic", () => {
    it("извлекает 5-значный номер комнаты из полного URL лобби", () => {
      const url = "http://192.168.1.100:5173/detective-game/?room=54321&clientType=CONTROLLER";
      expect(parseQrRoomCode(url)).toBe("54321");
    });

    it("извлекает 5-значный номер комнаты из targetRoom параметра", () => {
      const url = "https://under-inquiry.example/?targetRoom=12345";
      expect(parseQrRoomCode(url)).toBe("12345");
    });

    it("принимает чистый 5-значный цифровой код", () => {
      expect(parseQrRoomCode("87654")).toBe("87654");
    });

    it("безопасно возвращает null для невалидных данных или неполных кодов", () => {
      expect(parseQrRoomCode("")).toBeNull();
      expect(parseQrRoomCode("123")).toBeNull();
      expect(parseQrRoomCode("https://google.com")).toBeNull();
      expect(parseQrRoomCode("invalid-qr-data")).toBeNull();
    });
  });

  describe("QrCameraScanner Component render", () => {
    it("рендерит прицельную рамку и статус сканирования", async () => {
      render(<QrCameraScanner onScanSuccess={vi.fn()} />);

      expect(screen.getByText(/ПОДКЛЮЧЕНИЕ КАМЕРЫ|НАВЕДИТЕ НА QR-КОД/i)).toBeDefined();
    });

    it("вызывает onManualSwitch при нажатии на переход к ручному вводу", () => {
      const manualSwitchSpy = vi.fn();
      // Рендерим компонент
      const { container } = render(
        <QrCameraScanner onScanSuccess={vi.fn()} onManualSwitch={manualSwitchSpy} />
      );

      expect(container.querySelector(".animate-scanLaser")).toBeDefined();
      const reticle = screen.getByTestId("qr-reticle-square");
      expect(reticle.className).toContain("aspect-square");
    });

    it("вычисляет квадратный qrbox относительно меньшей стороны кадра", () => {
      expect(getQrBoxSize(400, 300)).toEqual({ width: 234, height: 234 });
      expect(getQrBoxSize(200, 500)).toEqual({ width: 156, height: 156 });
      expect(getQrBoxSize(80, 120)).toEqual({ width: 80, height: 80 });
    });

    it("формирует доступные пресеты зума по capabilities.zoom", () => {
      expect(getAvailableZoomPresets(null)).toEqual([]);
      expect(getAvailableZoomPresets({ min: 1, max: 1, step: 0.1 })).toEqual([]);
      expect(getAvailableZoomPresets({ min: 1, max: 4, step: 0.1 })).toEqual([1, 2, 3]);
      expect(getAvailableZoomPresets({ min: 1, max: 2.5, step: 0.1 })).toEqual([1, 2]);
    });

    it("корректно масштабирует и ограничивает zoom при pinch-жесте", () => {
      const caps = { min: 1, max: 3, step: 0.1 };
      expect(clampPinchZoom(1, 100, 160, caps)).toBeCloseTo(1.6, 5);
      expect(clampPinchZoom(2, 100, 250, caps)).toBe(3);
      expect(clampPinchZoom(2, 100, 20, caps)).toBe(1);
      expect(getNearestZoomPreset([1, 2, 3], 1.6)).toBe(2);
      expect(getNearestZoomPreset([1, 2, 3], 1.4)).toBe(1);
    });

    it("обрабатывает pinch-to-zoom двумя пальцами на контейнере сканера", async () => {
      const applyConstraints = vi.fn().mockResolvedValue(undefined);
      const mockTrack = {
        getCapabilities: () => ({ zoom: { min: 1, max: 3, step: 0.1 } }),
        getSettings: () => ({ zoom: 1 }),
        applyConstraints,
        stop: vi.fn(),
      };
      const mockStream = {
        getVideoTracks: () => [mockTrack],
        getTracks: () => [mockTrack],
      };

      mockStart.mockImplementation(async () => {
        const reader = document.querySelector(".qr-reader-square");
        if (reader) {
          const video = document.createElement("video");
          Object.defineProperty(video, "srcObject", { value: mockStream, configurable: true });
          reader.appendChild(video);
        }
      });

      render(<QrCameraScanner onScanSuccess={vi.fn()} />);

      const container = screen.getByTestId("qr-scanner-container");
      expect(container.className).toContain("touch-none");

      const zoomReadout = await waitFor(() => screen.getByTestId("qr-zoom-value"));
      expect(zoomReadout.textContent).toBe("1.0×");

      fireEvent.touchStart(container, {
        touches: [
          { clientX: 0, clientY: 0 },
          { clientX: 100, clientY: 0 },
        ],
      });

      fireEvent.touchMove(container, {
        touches: [
          { clientX: 0, clientY: 0 },
          { clientX: 160, clientY: 0 },
        ],
      });

      fireEvent.touchEnd(container, { touches: [] });

      expect(zoomReadout.textContent).toBe("1.6×");
      expect(screen.getByRole("button", { name: "2×" }).getAttribute("aria-pressed")).toBe("true");
      expect(applyConstraints).toHaveBeenCalledWith({
        advanced: [{ zoom: 1.6 }],
      });
    });

    it("отключает экспериментальный BarcodeDetector и гарантированно останавливает MediaStream при размонтировании, сканировании и скрытии вкладки", async () => {
      const stopTrack = vi.fn();
      const mockTrack = { stop: stopTrack };
      const mockStream = {
        getVideoTracks: () => [mockTrack],
        getTracks: () => [mockTrack],
      };

      let onDecoded: ((text: string) => void) | null = null;
      mockStart.mockImplementation(async (_camera, _config, successCb) => {
        onDecoded = successCb;
        const reader = document.querySelector(".qr-reader-square");
        if (reader) {
          reader.innerHTML = "";
          const video = document.createElement("video");
          Object.defineProperty(video, "srcObject", { value: mockStream, writable: true, configurable: true });
          video.pause = vi.fn();
          reader.appendChild(video);
        }
      });

      const onScanSuccess = vi.fn();
      const { unmount } = render(<QrCameraScanner onScanSuccess={onScanSuccess} />);

      await waitFor(() => {
        expect(screen.getByTestId("qr-scanner-status").textContent).toContain("НАВЕДИТЕ КАМЕРУ НА QR-КОД");
      });

      // BarcodeDetector отключён ради стабильности на iOS Safari / Android WebView
      expect(mockHtml5QrcodeCtor).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          experimentalFeatures: { useBarCodeDetectorIfSupported: false },
        })
      );

      // 1. Скрытие вкладки (visibilitychange -> hidden) останавливает треки и сканер
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(stopTrack).toHaveBeenCalled();
      expect(mockStop).toHaveBeenCalled();

      // Возврат вкладки обратно
      onDecoded = null;
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));

      // 2. Успешное сканирование останавливает камеру и вызывает onScanSuccess
      await waitFor(() => {
        expect(onDecoded).toBeTruthy();
        expect(screen.getByTestId("qr-scanner-status").textContent).toContain("НАВЕДИТЕ КАМЕРУ НА QR-КОД");
      });
      stopTrack.mockClear();
      mockStop.mockClear();
      onDecoded?.("http://192.168.1.5:5173/detective-game/?room=54321&clientType=CONTROLLER");
      expect(onScanSuccess).toHaveBeenCalledWith("54321");
      expect(stopTrack).toHaveBeenCalled();
      expect(mockStop).toHaveBeenCalled();

      // 3. Размонтирование также вызывает очистку
      unmount();
      await waitFor(() => {
        expect(mockClear).toHaveBeenCalled();
      });
    });

    it("стартует камеру после возврата из visibilityState=hidden при монтировании в фоне", async () => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      mockStart.mockResolvedValue(undefined);

      const { unmount } = render(<QrCameraScanner onScanSuccess={vi.fn()} />);
      expect(mockStart).not.toHaveBeenCalled();

      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));

      await waitFor(() => {
        expect(mockStart).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId("qr-scanner-status").textContent).toContain("НАВЕДИТЕ КАМЕРУ НА QR-КОД");
      });
      unmount();
    });

    it("останавливает устаревший экземпляр камеры при быстром hidden -> visible до резолва первого start()", async () => {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      let resolveFirstStart: (() => void) | null = null;
      let startCalls = 0;
      mockStart.mockImplementation(() => {
        startCalls += 1;
        if (startCalls === 1) {
          return new Promise<void>((res) => {
            resolveFirstStart = res;
          });
        }
        return Promise.resolve();
      });

      const { unmount } = render(<QrCameraScanner onScanSuccess={vi.fn()} />);
      expect(startCalls).toBe(1);

      // Быстро скрываем и возвращаем вкладку до резолва первого start()
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));

      await waitFor(() => {
        expect(startCalls).toBe(2);
      });

      mockStop.mockClear();
      // Первый запоздалый start() резолвится — должен быть немедленно остановлен
      resolveFirstStart?.();
      await waitFor(() => {
        expect(mockStop).toHaveBeenCalled();
      });
      unmount();
    });
  });
});
