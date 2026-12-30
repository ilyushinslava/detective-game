import { useTranslation } from "../../i18n/context";
import { selectGateway } from "../../config/gatewaySession";
import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { soundManager } from "../../utils/audio";
import { hapticSelection, hapticSuccess } from "../../utils/haptics";
import { Button } from "../ui/Button";
import {
  useQrCameraZoom,
  getAvailableZoomPresets,
  getNearestZoomPreset,
  clampPinchZoom,
  type ExtendedTrackConstraintSet,
} from "./useQrCameraZoom";
import { useQrScannerShutdown } from "./useQrScannerShutdown";

export { getAvailableZoomPresets, getNearestZoomPreset, clampPinchZoom };

type ExtendedTrackCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
};

export function getQrBoxSize(viewfinderWidth: number, viewfinderHeight: number): { width: number; height: number } {
  const minEdge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight));
  const size = Math.min(minEdge, Math.max(100, Math.floor(minEdge * 0.78)));
  return { width: size, height: size };
}

export function parseQrRoomCode(decodedText: string): string | null {
  if (!decodedText) return null;
  const trimmed = decodedText.trim();

  // 1. Прямой 5-значный цифровой код
  if (/^\d{5}$/.test(trimmed)) {
    return trimmed;
  }

  // 2. URL с параметром room или targetRoom (в query или hash, включая кодированные параметры и кириллицу)
  try {
    const url = new URL(trimmed);
    const rawRoom = url.searchParams.get("room") || url.searchParams.get("targetRoom");
    const room = rawRoom?.trim();
    if (room && /^\d{5}$/.test(room)) {
      return room;
    }
    if (url.hash) {
      const hashMatch = url.hash.match(/[?&#](?:room|targetRoom)=([^&#\s]+)/i);
      if (hashMatch) {
        const decoded = decodeURIComponent(hashMatch[1]).trim();
        if (/^\d{5}$/.test(decoded)) return decoded;
      }
    }
  } catch {
    // В случае относительного URL или строки параметров вида "?room=12345"
    const match = trimmed.match(/[?&#](?:room|targetRoom)=([^&#\s]+)/i);
    if (match) {
      try {
        const decoded = decodeURIComponent(match[1]).trim();
        if (/^\d{5}$/.test(decoded)) return decoded;
      } catch {
        if (/^\d{5}$/.test(match[1])) return match[1];
      }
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
  const { t: { gameplay: g } } = useTranslation();
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(true);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [restartEpoch, setRestartEpoch] = useState<number>(0);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const readerContainerRef = useRef<HTMLDivElement | null>(null);
  const isStoppedRef = useRef<boolean>(false);
  const hasScannedRef = useRef<boolean>(false);
  const onScanSuccessRef = useRef(onScanSuccess);
  onScanSuccessRef.current = onScanSuccess;
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerId = useRef<string>(`qr-reader-${Math.random().toString(36).substring(2, 9)}`);

  const {
    zoomValue,
    zoomPresets,
    nearestZoomPreset,
    applyCameraZoom,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    cancelPendingZoomRaf,
    resetZoomGestures,
    resetZoomCapabilities,
    initZoomFromTrack,
  } = useQrCameraZoom(videoTrackRef);

  const { stopScannerInstance } = useQrScannerShutdown({
    scannerRef,
    videoTrackRef,
    activeStreamRef,
    readerContainerRef,
    isStoppedRef,
  });

  useEffect(() => {
    let cancelled = false;
    let html5QrCode: Html5Qrcode | null = null;
    let fallbackScanTimer: ReturnType<typeof setInterval> | null = null;
    let videoMetaCleanup: (() => void) | null = null;

    const clearFallbackLoop = () => {
      if (fallbackScanTimer !== null) {
        clearInterval(fallbackScanTimer);
        fallbackScanTimer = null;
      }
      if (videoMetaCleanup) {
        videoMetaCleanup();
        videoMetaCleanup = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        cancelled = true;
        isStoppedRef.current = true;
        clearFallbackLoop();
        resetZoomGestures();
        stopScannerInstance(html5QrCode ?? scannerRef.current);
      } else if (document.visibilityState === "visible" && !hasScannedRef.current) {
        setRestartEpoch((n) => n + 1);
      }
    };

    const handlePageHide = () => {
      cancelled = true;
      isStoppedRef.current = true;
      clearFallbackLoop();
      cancelPendingZoomRaf();
      stopScannerInstance(html5QrCode ?? scannerRef.current);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return () => {
        cancelled = true;
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        window.removeEventListener("pagehide", handlePageHide);
      };
    }

    isStoppedRef.current = false;
    hasScannedRef.current = false;
    videoTrackRef.current = null;
    activeStreamRef.current = null;
    setIsInitializing(true);
    setCameraError(null);
    setScanHint(null);
    resetZoomCapabilities();

    try {
      // Отключаем экспериментальный BarcodeDetector: на iOS Safari и ряде Android WebView
      // он молча ломает декодирование. Чистый ZXing работает стабильно на всех устройствах.
      html5QrCode = new Html5Qrcode(containerId.current, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        experimentalFeatures: { useBarCodeDetectorIfSupported: false },
      });
      scannerRef.current = html5QrCode;

      // Не передаём qrbox в html5-qrcode, чтобы избежать расхождения координат кропа
      // при object-fit: cover и 16:9-видеопотоке на iOS Safari: декодируется весь кадр целиком.
      const config = {
        fps: 10,
        disableFlip: false,
        videoConstraints: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      const handleDecodedPayload = (decodedText: string) => {
        if (cancelled || isStoppedRef.current) return;
        const roomCode = parseQrRoomCode(decodedText);
        if (roomCode) {
          cancelled = true;
          isStoppedRef.current = true;
          hasScannedRef.current = true;
          clearFallbackLoop();
          soundManager.play("impact");
          hapticSuccess();
          stopScannerInstance(html5QrCode);
          const queryPart = decodedText.includes("?") ? decodedText.split("?")[1].split("#")[0] : "";
          if (queryPart) {
            const params = new URLSearchParams(queryPart);
            selectGateway(params.get("gateway"));
          }
          onScanSuccessRef.current(roomCode);
        } else {
          setScanHint(g.scanTheQrCodeOnTheTv);
          if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
          hintTimerRef.current = setTimeout(() => {
            setScanHint(null);
          }, 2500);
        }
      };

      html5QrCode
        .start(
          { facingMode: "environment" },
          config,
          handleDecodedPayload,
          () => {
            // Игнорируем промежуточные кадры без QR
          }
        )
        .then(() => {
          if (cancelled || isStoppedRef.current) {
            stopScannerInstance(html5QrCode);
            return;
          }

          // Извлекаем активный видеотрек для непрерывного автофокуса, зума, сохранения пропорций видео и резервного чтения кадров
          try {
            const videos = Array.from(readerContainerRef.current?.querySelectorAll("video") ?? []);
            const videoEl = (videos.find((v) => Boolean(v.srcObject)) ?? videos[0] ?? null) as HTMLVideoElement | null;
            const stream = videoEl?.srcObject as MediaStream | null;
            if (stream) {
              activeStreamRef.current = stream;
            }

            // Синхронизируем ориентацию <video>, чтобы html5-qrcode не сплющивал 16:9 кадр в квадрат 1:1
            if (videoEl && readerContainerRef.current) {
              const syncVideoGeometry = () => {
                const container = readerContainerRef.current;
                if (!container) return;
                const vw = videoEl.videoWidth;
                const vh = videoEl.videoHeight;
                if (vw > 0 && vh > 0) {
                  container.dataset.videoOrientation = vw >= vh ? "landscape" : "portrait";
                  // Исправляем пропорции внутреннего canvas html5-qrcode, если он инициализировался сплющенным
                  const internalCanvas = container.querySelector("canvas") as HTMLCanvasElement | null;
                  if (internalCanvas && internalCanvas.width > 0 && internalCanvas.height > 0) {
                    const videoRatio = vw / vh;
                    const canvasRatio = internalCanvas.width / internalCanvas.height;
                    if (Math.abs(videoRatio - canvasRatio) > 0.15) {
                      const targetW = Math.min(vw, 640);
                      internalCanvas.width = targetW;
                      internalCanvas.height = Math.max(1, Math.round(targetW / videoRatio));
                    }
                  }
                }
              };
              syncVideoGeometry();
              videoEl.addEventListener("loadedmetadata", syncVideoGeometry);
              videoEl.addEventListener("resize", syncVideoGeometry);
              videoMetaCleanup = () => {
                videoEl.removeEventListener("loadedmetadata", syncVideoGeometry);
                videoEl.removeEventListener("resize", syncVideoGeometry);
              };

              // Резервный цикл чтения кадра с canvas (willReadFrequently: true) при наличии нативного BarcodeDetector
              const BarcodeDetectorCtor = (
                window as unknown as {
                  BarcodeDetector?: new (opts: { formats: string[] }) => {
                    detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
                  };
                }
              ).BarcodeDetector;
              if (typeof BarcodeDetectorCtor === "function") {
                try {
                  const detector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
                  const probeCanvas = document.createElement("canvas");
                  const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });
                  let isDetecting = false;
                  let frameTick = 0;

                  if (probeCtx) {
                    fallbackScanTimer = setInterval(() => {
                      if (cancelled || isStoppedRef.current || isDetecting) return;
                      if (videoEl.readyState < 2 || videoEl.videoWidth <= 0 || videoEl.videoHeight <= 0) return;

                      isDetecting = true;
                      frameTick += 1;
                      try {
                        const vw = videoEl.videoWidth;
                        const vh = videoEl.videoHeight;
                        // Чередуем центральный квадрат (совпадает с прицелом) и полный кадр без искажения пропорций
                        const useCenterCrop = frameTick % 2 === 1;
                        if (useCenterCrop) {
                          const side = Math.min(vw, vh);
                          const sx = Math.floor((vw - side) / 2);
                          const sy = Math.floor((vh - side) / 2);
                          const target = Math.min(side, 720);
                          if (probeCanvas.width !== target || probeCanvas.height !== target) {
                            probeCanvas.width = target;
                            probeCanvas.height = target;
                          }
                          probeCtx.drawImage(videoEl, sx, sy, side, side, 0, 0, target, target);
                        } else {
                          const scale = Math.min(1, 720 / Math.max(vw, vh));
                          const tw = Math.max(1, Math.round(vw * scale));
                          const th = Math.max(1, Math.round(vh * scale));
                          if (probeCanvas.width !== tw || probeCanvas.height !== th) {
                            probeCanvas.width = tw;
                            probeCanvas.height = th;
                          }
                          probeCtx.drawImage(videoEl, 0, 0, vw, vh, 0, 0, tw, th);
                        }

                        void detector
                          .detect(probeCanvas)
                          .then((codes) => {
                            if (cancelled || isStoppedRef.current || !Array.isArray(codes)) return;
                            for (const item of codes) {
                              if (item?.rawValue) {
                                handleDecodedPayload(item.rawValue);
                                break;
                              }
                            }
                          })
                          .catch(() => {})
                          .finally(() => {
                            isDetecting = false;
                          });
                      } catch {
                        isDetecting = false;
                      }
                    }, 220);
                  }
                } catch {}
              }
            }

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

              initZoomFromTrack(track, caps?.zoom);
            }
          } catch {}

          setIsInitializing(false);
        })
        .catch((err) => {
          if (cancelled || isStoppedRef.current) return;
          console.warn("[QrCameraScanner] Camera start error:", err);
          setIsInitializing(false);
          setCameraError(g.cameraUnavailableOrPermissionDenied);
        });
    } catch (err: any) {
      console.warn("[QrCameraScanner] Initialization exception:", err);
      setIsInitializing(false);
      setCameraError(g.couldnTStartCamera);
    }

    return () => {
      cancelled = true;
      isStoppedRef.current = true;
      clearFallbackLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
        hintTimerRef.current = null;
      }
      resetZoomGestures();
      stopScannerInstance(html5QrCode);
      if (scannerRef.current === html5QrCode) {
        scannerRef.current = null;
      }
    };
  }, [
    restartEpoch,
    cancelPendingZoomRaf,
    resetZoomGestures,
    resetZoomCapabilities,
    initZoomFromTrack,
    stopScannerInstance,
  ]);

  return (
    <div
      data-testid="qr-scanner-container"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      className={`relative w-full h-full aspect-square flex flex-col items-center justify-center overflow-hidden rounded-2xl bg-black border border-white/10 select-none touch-none ${className}`}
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
              {g.noCameraAccess}
            </div>
            <div className="text-xs font-sans text-zinc-300 max-w-xs leading-relaxed">
              {g.allowCameraAccessOrEnterTheMorse}
            </div>
          </div>
          {onManualSwitch && (
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                hapticSelection();
                onManualSwitch();
              }}
              className="text-xs font-sans font-bold uppercase tracking-widest"
            >
              {g.useMorseCode}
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

          {/* Статусная подсказка вверху (обёртка absolute — .neo-clearance-tag имеет position: relative) */}
          <div className="absolute top-2.5 inset-x-3 z-20 flex justify-center pointer-events-none">
            <div
              className={`neo-clearance-tag ${scanHint ? "neo-clearance-tag--threat" : "neo-clearance-tag--law"} max-w-full`}
            >
              <div className="neo-clearance-spine" aria-hidden="true" />
              <span
                data-testid="qr-scanner-status"
                className="relative z-10 px-2.5 py-1.5 text-[11px] font-display tracking-wider uppercase text-zinc-100 font-bold flex items-center justify-center text-center gap-2 leading-tight min-w-0 max-w-full whitespace-normal break-words"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    scanHint
                      ? "bg-rose-500"
                      : isInitializing
                        ? "bg-blue-500 animate-pulse"
                        : "bg-emerald-400"
                  }`}
                />
                <span className="min-w-0 break-words">
                  {scanHint
                    ? scanHint
                    : isInitializing
                      ? g.startingCamera
                      : g.cameraOnAimAtQrCode}
                </span>
              </span>
            </div>
          </div>

          {/* Контролы аппаратного зума (отображаются только при поддержке capabilities.zoom) */}
          {zoomPresets.length > 1 && (
            <div
              role="group"
              aria-label={g.cameraZoom}
              className="pointer-events-auto absolute bottom-2.5 inset-x-0 mx-auto w-fit z-20 flex items-center gap-1 rounded-xl bg-black/75 border border-white/15 p-1"
            >
              {zoomPresets.map((preset) => {
                const isActive = preset === nearestZoomPreset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => applyCameraZoom(preset)}
                    className={`min-w-[44px] min-h-[44px] px-2.5 rounded-neo-control font-mono text-xs font-bold tracking-wider transition-colors cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                      isActive
                        ? "bg-blue-600 text-white border border-blue-400/70"
                        : "bg-zinc-900/80 text-zinc-300 border border-white/10 hover:text-white hover:border-white/25"
                    }`}
                  >
                    {preset}×
                  </button>
                );
              })}
              <span
                data-testid="qr-zoom-value"
                className="px-2 font-mono text-xs font-bold tabular-nums text-zinc-200 select-none"
              >
                {zoomValue.toFixed(1)}×
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
