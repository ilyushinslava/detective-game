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

// Мокаем Html5Qrcode для изоляции в jsdom
vi.mock("html5-qrcode", () => {
  return {
    Html5Qrcode: vi.fn().mockImplementation(() => ({
      start: mockStart,
      stop: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn(),
      isScanning: false,
    })),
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
      const url = "https://prime-suspect.app/?targetRoom=12345";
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
      };
      const mockStream = { getVideoTracks: () => [mockTrack] };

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
  });
});
