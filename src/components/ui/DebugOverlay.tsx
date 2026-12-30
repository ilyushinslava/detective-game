import React, { useEffect, useRef, useState } from "react";
import { activeGateway, resolveGatewayEndpoints, subscribeGateway } from "../../config/gatewaySession";
import { partyService } from "../../utils/partyPeer";
import { buildBugReportText, copyTextToClipboard, getRecentBugReportErrors, getRecentWsCloseEvents, sanitizeUrlForReport } from "../../utils/bugReport";

export interface DebugOverlayProps {
  screen?: string;
  phase?: string;
  roomId?: string;
}

export function isDebugOverlayEnabled(): boolean {
  if (typeof window === "undefined" || !window.location) return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get("debug") === "1";
  } catch {
    return false;
  }
}

function readTvLiteFlag(): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement && document.documentElement.classList.contains("tv-lite")) {
    return true;
  }
  return Boolean(document.querySelector(".tv-lite"));
}

function readGatewayText(): string {
  try {
    const active = activeGateway();
    if (active) {
      return sanitizeUrlForReport(active).replace(/^https?:\/\//i, "");
    }
    const endpoints = resolveGatewayEndpoints();
    return endpoints && endpoints.host ? endpoints.host : "local";
  } catch {
    return "unknown";
  }
}

function readDiagnostics() {
  const events = getRecentWsCloseEvents();
  const code = events[events.length - 1]?.code ?? "—";
  const socket = partyService.socket;
  const status = socket ? ["connecting", "open", "closing", "closed"][socket.readyState] : "idle";
  return `WS ${status} · close ${code} · errors ${getRecentBugReportErrors().length}`;
}

export const DebugOverlay: React.FC<DebugOverlayProps> = ({ screen, phase, roomId }) => {
  const [diagnostics, setDiagnostics] = useState(readDiagnostics);
  const [copyLabel, setCopyLabel] = useState("Copy");
  const copyReport = async () => {
    const ok = await copyTextToClipboard(buildBugReportText({ screen, phase, roomId }));
    setCopyLabel(ok ? "Copied" : "Retry");
  };
  const [collapsed, setCollapsed] = useState(false);
  const [fps, setFps] = useState<number>(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine !== false : true
  );
  const [isTvLite, setIsTvLite] = useState<boolean>(() => readTvLiteFlag());
  const [gateway, setGateway] = useState<string>(() => readGatewayText());

  const frameCountRef = useRef(0);
  const lastSampleRef = useRef(0);
  const lastFpsRef = useRef(-1);
  const lastTvLiteRef = useRef(isTvLite);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
      return;
    }

    let rafId = 0;
    let active = true;
    lastSampleRef.current = typeof performance !== "undefined" ? performance.now() : Date.now();
    frameCountRef.current = 0;

    const tick = (now: number) => {
      if (!active) return;
      frameCountRef.current += 1;
      const elapsed = now - lastSampleRef.current;

      if (elapsed >= 500) {
        setDiagnostics(readDiagnostics());
        const measuredFps = Math.round((frameCountRef.current * 1000) / elapsed);
        frameCountRef.current = 0;
        lastSampleRef.current = now;

        if (measuredFps !== lastFpsRef.current) {
          lastFpsRef.current = measuredFps;
          setFps(measuredFps);
        }

        const nextTvLite = readTvLiteFlag();
        if (nextTvLite !== lastTvLiteRef.current) {
          lastTvLiteRef.current = nextTvLite;
          setIsTvLite(nextTvLite);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      active = false;
      if (rafId && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    const syncGateway = () => setGateway(readGatewayText());
    syncGateway();
    return subscribeGateway(syncGateway);
  }, []);

  if (collapsed) {
    return (
      <div
        data-testid="debug-overlay"
        className="fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] z-[9999] pointer-events-none select-none"
      >
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="Развернуть дебаг-панель"
          className="pointer-events-auto rounded-neo-control bg-[#07080B]/85 border border-white/15 px-2 py-1 font-mono text-[11px] leading-tight text-zinc-200 hover:border-blue-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
        >
          DBG {fps}
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="debug-overlay"
      className="fixed top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] z-[9999] pointer-events-none select-none max-w-[260px]"
    >
      <div className="rounded-neo-control bg-[#07080B]/85 border border-white/15 px-2.5 py-2 font-mono text-[11px] leading-snug text-zinc-200 shadow-lg">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1 mb-1">
          <span className="font-bold text-zinc-100 tracking-wider">DEBUG</span>
          <button
            type="button"
            onClick={copyReport}
            aria-label="Copy"
            className="pointer-events-auto rounded bg-white/10 px-2 py-1 text-zinc-100 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            {copyLabel}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-label="Свернуть дебаг-панель"
            className="pointer-events-auto px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-zinc-200 text-[11px] leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
          >
            _
          </button>
        </div>

        <div className="space-y-0.5">
          <div className="text-zinc-200">{diagnostics}</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400">FPS</span>
            <span className="tabular-nums text-zinc-100">{fps}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400">TV-Lite</span>
            <span className={isTvLite ? "text-blue-400" : "text-zinc-300"}>
              {isTvLite ? "ON" : "OFF"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400">Net</span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`inline-block w-1.5 h-1.5 rounded-full ${isOnline ? "bg-emerald-400" : "bg-rose-500"}`}
              />
              <span className={isOnline ? "text-zinc-100" : "text-rose-400"}>
                {isOnline ? "online" : "offline"}
              </span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-400 shrink-0">GW</span>
            <span className="text-zinc-300 break-all text-right">{gateway}</span>
          </div>
          {screen && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 shrink-0">Screen</span>
              <span className="text-zinc-100 text-right">{screen}</span>
            </div>
          )}
          {phase && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 shrink-0">Phase</span>
              <span className="text-zinc-100 text-right">{phase}</span>
            </div>
          )}
          {roomId && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400 shrink-0">Room</span>
              <span className="text-zinc-100 text-right">{roomId}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DebugOverlay;
