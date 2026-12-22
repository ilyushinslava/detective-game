import { selectGateway } from "../../config/gatewaySession";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { soundManager } from "../../utils/audio";
import { triggerHaptic } from "../../utils/haptics";
import { Button } from "../ui/Button";

interface ZoomCapabilities {
  min: number;
  max: number;
  step: number;
}

type ExtendedTrackCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
};

type ExtendedTrackConstraintSet = MediaTrackConstraintSet & {
  zoom?: number;
  focusMode?: string;
};

const ZOOM_PRESETS = [1, 2, 3] as const;

export function getQrBoxSize(viewfinderWidth: number, viewfinderHeight: number): { width: number; height: number } {
  const minEdge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight));
  const size = Math.min(minEdge, Math.max(100, Math.floor(minEdge * 0.78)));
  return { width: size, height: size };
}

export function getAvailableZoomPresets(capabilities: ZoomCapabilities | null): number[] {
  if (!capabilities || !(capabilities.max > capabilities.min)) return [];
  const levels = ZOOM_PRESETS.filter((z) => z >= capabilities.min && z <= capabilities.max);
  if (levels.length === 0) {
    return [Number(capabilities.min.toFixed(1)), Number(capabilities.max.toFixed(1))];
  }
  if (levels.length === 1 && capabilities.max > levels[0]) {
    levels.push(Number(capabilities.max.toFixed(1)) as 1 | 2 | 3);
  }
  return Array.from(new Set(levels));
}

export function parseQrRoomCode(decodedText: string): string | null {
  if (!decodedText) return null;
  const trimmed = decodedText.trim();

  // 1. Прямой 5-значный цифровой код
  if (/^\d{5}$/.test(trimmed)) {
    return trimmed;
  }

  // 2. URL с параметром room или targetRoom
  try {
    const url = new URL(trimmed);
    const room = url.searchParams.get("room") || url.searchParams.get("targetRoom");
    if (room && /^\d{5}$/.test(room)) {
      return room;
    }
  } catch {
    // В случае относительного URL или строки параметров вида "?room=12345"
    const match = trimmed.match(/[?&](?:room|targetRoom)=(\d{5})/);
    if (match) {
      return match[1];
    }
  }

  return null;
}

export interface QrCameraScannerProps {
  onScanSuccess: (roomCode: string) => void;
  onManualSwitch?: () => void;
  className?: string;
}

export const QrCameraScanner: React.FC<QrCameraScannerProps> = ({
  onScanSuccess,
  onManualSwitch,
  className = "",
}) => {
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [zoomCapabilities, setZoomCapabilities] = useState<ZoomCapabilities | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const readerContainerRef = useRef<HTMLDivElement | null>(null);
  const isStoppedRef = useRef<boolean>(false);
  const containerId = useRef<string>(`qr-reader-${Math.random().toString(36).substring(2, 9)}`);

  const zoomPresets = useMemo(() => getAvailableZoomPresets(zoomCapabilities), [zoomCapabilities]);

  const applyCameraZoom = useCallback((nextZoom: number) => {
    const track = videoTrackRef.current;
    const caps = zoomCapabilities;
    if (!track || !caps || typeof track.applyConstraints !== "function") return;
    const clamped = Math.min(caps.max, Math.max(caps.min, nextZoom));
    setZoomValue(clamped);
    triggerHaptic("light");
    try {
      const constraints: MediaTrackConstraints = {
        advanced: [{ zoom: clamped } as ExtendedTrackConstraintSet],
      };
      void track.applyConstraints(constraints).catch(() => {});
    } catch {}
  }, [zoomCapabilities]);

  useEffect(() => {
    isStoppedRef.current = false;
    videoTrackRef.current = null;
    setZoomCapabilities(null);
    let html5QrCode: Html5Qrcode | null = null;

    try {
      html5QrCode = new Html5Qrcode(containerId.current, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      scannerRef.current = html5QrCode;

      const config = {
        fps: 15,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) =>
          getQrBoxSize(viewfinderWidth, viewfinderHeight),
        videoConstraints: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      html5QrCode
        .start(
          { facingMode: "environment" },
          config,
          (decodedText) => {
            if (isStoppedRef.current) return;
            const roomCode = parseQrRoomCode(decodedText);
            if (roomCode) {
              isStoppedRef.current = true;
              soundManager.play("impact");
              triggerHaptic("heavy");
              try {
                if (html5QrCode && html5QrCode.isScanning) {
                  html5QrCode.stop().catch(() => {});
                }
              } catch {}
              const params = new URLSearchParams(decodedText.split("?")[1]);
              selectGateway(params.get("gateway"));
              onScanSuccess(roomCode);
            }
          },
          () => {
            // Игнорируем промежуточные кадры без QR
          }
        )
        .then(() => {
          if (isStoppedRef.current) {
            try {
              html5QrCode
                ?.stop()
                .catch(() => {})
                .finally(() => {
                  try {
                    html5QrCode?.clear();
                  } catch {}
                });
            } catch {}
            return;
          }

          // Извлекаем активный видеотрек для непрерывного автофокуса и аппаратного зума
          try {
            const videoEl = readerContainerRef.current?.querySelector("video") as HTMLVideoElement | null;
            const stream = videoEl?.srcObject as MediaStream | null;
            const track = stream?.getVideoTracks?.()[0] ?? null;
            if (track) {
              videoTrackRef.current = track;
              const caps = (typeof track.getCapabilities === "function"
                ? track.getCapabilities()
                : null) as ExtendedTrackCapabilities | null;

              if (caps?.focusMode?.includes("continuous") && typeof track.applyConstraints === "function") {
                void track
                  .applyConstraints({
                    advanced: [{ focusMode: "continuous" } as ExtendedTrackConstraintSet],
                  })
                  .catch(() => {});
              }

              if (
                caps?.zoom &&
                typeof caps.zoom.min === "number" &&
                typeof caps.zoom.max === "number" &&
                caps.zoom.max > caps.zoom.min
              ) {
                const step = typeof caps.zoom.step === "number" && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
                setZoomCapabilities({ min: caps.zoom.min, max: caps.zoom.max, step });
                const settings = (typeof track.getSettings === "function"
                  ? track.getSettings()
                  : {}) as MediaTrackSettings & { zoom?: number };
                const currentZoom =
                  typeof settings.zoom === "number" ? settings.zoom : Math.max(caps.zoom.min, Math.min(caps.zoom.max, 1));
                setZoomValue(currentZoom);
              }
            }
          } catch {}

          setIsInitializing(false);
        })
        .catch((err) => {
          if (isStoppedRef.current) return;
          console.warn("[QrCameraScanner] Camera start error:", err);
          setIsInitializing(false);
          setCameraError("Камера недоступна или нет разрешения");
        });
    } catch (err: any) {
      console.warn("[QrCameraScanner] Initialization exception:", err);
      setIsInitializing(false);
      setCameraError("Не удалось запустить камеру");
    }

    return () => {
      isStoppedRef.current = true;
      videoTrackRef.current = null;
      if (html5QrCode) {
        try {
          if (html5QrCode.isScanning) {
            html5QrCode.stop().catch(() => {});
          }
          html5QrCode.clear();
        } catch {}
      }
    };
  }, [onScanSuccess]);

  return (
    <div
      className={`relative w-full h-full aspect-square flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-black border border-white/10 select-none ${className}`}
    >
      {/* HTML5 QR Code Container */}
      <div
        ref={readerContainerRef}
        id={containerId.current}
        className="qr-reader-square absolute inset-0 w-full h-full overflow-hidden"
      />

      {/* Оверлей ошибки камеры */}
      {cameraError ? (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center bg-background-main/95 space-y-4">
          <div
            className="relative w-12 h-12 rounded-2xl border border-rose-500/40 bg-rose-950/50 flex items-center justify-center text-rose-400"
            style={{ "--neo-vf-color": "var(--neo-viewfinder-threat)" } as React.CSSProperties}
          >
            <span className="neo-vf-corner neo-vf-tl" />
            <span className="neo-vf-corner neo-vf-tr" />
            <span className="neo-vf-corner neo-vf-bl" />
            <span className="neo-vf-corner neo-vf-br" />
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-display font-bold uppercase tracking-wider text-rose-400">
              НЕТ ДОСТУПА К КАМЕРЕ
            </div>
            <div className="text-xs font-sans text-zinc-300 max-w-xs leading-relaxed">
              Разрешите доступ к камере или используйте ввод кода Морзе
            </div>
          </div>
          {onManualSwitch && (
            <Button
              variant="secondary"
              type="button"
              onClick={onManualSwitch}
              className="text-xs font-sans font-bold uppercase tracking-widest"
            >
              Подключиться по Морзе
            </Button>
          )}
        </div>
      ) : (
        /* Нео-нуар прицельная рамка (Reticle) */
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10 p-3">
          {/* Полупрозрачное затенение краев */}
          <div className="absolute inset-0 bg-black/45 sm:bg-black/35" />

          {/* Прицельный квадрат 1:1, строго совпадающий с областью декодирования */}
          <div
            data-testid="qr-reticle-square"
            className="relative aspect-square w-[78%] max-w-[260px] max-h-full shrink-0 rounded-xl flex items-center justify-center overflow-hidden"
          >
            {/* Лазерная полоса сканирования (GPU transform + opacity, строго внутри квадрата) */}
            <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none animate-scanLaser">
              <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-blue-500 to-transparent shadow-[0_0_12px_rgba(37,99,235,0.9)]" />
            </div>

            {/* Угловые скобки видоискателя */}
            <span className="neo-vf-corner neo-vf-tl" />
            <span className="neo-vf-corner neo-vf-tr" />
            <span className="neo-vf-corner neo-vf-bl" />
            <span className="neo-vf-corner neo-vf-br" />
          </div>

          {/* Статусная подсказка вверху */}
          <div className="neo-clearance-tag neo-clearance-tag--law absolute top-2.5 inset-x-0 mx-auto w-fit max-w-[calc(100%-1.5rem)] z-10 pr-3">
            <div className="neo-clearance-spine" />
            <span className="px-2.5 py-1 text-[11px] font-display tracking-widest uppercase text-zinc-200 font-bold flex items-center gap-2 leading-tight">
              <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
              <span>{isInitializing ? "ПОДКЛЮЧЕНИЕ КАМЕРЫ..." : "НАВЕДИТЕ НА QR-КОД ТВ"}</span>
            </span>
          </div>

          {/* Контролы аппаратного зума (отображаются только при поддержке capabilities.zoom) */}
          {zoomPresets.length > 1 && (
            <div
              role="group"
              aria-label="Масштаб камеры"
              className="pointer-events-auto absolute bottom-2.5 inset-x-0 mx-auto w-fit z-20 flex items-center gap-1 rounded-xl bg-black/75 border border-white/15 p-1"
            >
              {zoomPresets.map((preset) => {
                const isActive = Math.abs(zoomValue - preset) < 0.25;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => applyCameraZoom(preset)}
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-lg font-mono text-xs font-bold tracking-wider transition-colors cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      isActive
                        ? "bg-blue-600 text-white border border-blue-400/70"
                        : "bg-zinc-900/80 text-zinc-300 border border-white/10 hover:text-white hover:border-white/25"
                    }`}
                  >
                    {preset}×
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
