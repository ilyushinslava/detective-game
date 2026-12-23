import { I18nContext } from "../i18n/context";
import { ru } from "../i18n/ru";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { GAME_CONFIG } from "../config/gameConfig";

const CRASH_REPORT_SESSION_KEY = "tv_crash_reported_v1";

interface TvErrorBoundaryProps {
  children: ReactNode;
  fallback?: (error: Error, reset: () => void) => ReactNode;
  onReset?: () => void;
  autoReloadSeconds?: number;
  enableAutoReload?: boolean;
}

interface TvErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  countdown: number;
}

export class TvErrorBoundary extends Component<
  TvErrorBoundaryProps,
  TvErrorBoundaryState
> {
  static contextType = I18nContext;
  declare context: React.ContextType<typeof I18nContext>;
  private timerId: number | null = null;

  constructor(props: TvErrorBoundaryProps) {
    super(props);
    const initialSeconds = props.autoReloadSeconds ?? 5;
    this.state = {
      hasError: false,
      error: null,
      countdown: initialSeconds,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<TvErrorBoundaryState> {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error("[TvErrorBoundary] Uncaught application error:", error, errorInfo);
    this.reportCrashToSupabase(error, errorInfo);
    this.startCountdown();
  }

  private reportCrashToSupabase(error: Error, errorInfo: ErrorInfo): void {
    try {
      if (!isSupabaseConfigured) return;

      if (typeof window !== "undefined" && window.sessionStorage) {
        if (window.sessionStorage.getItem(CRASH_REPORT_SESSION_KEY) === "1") {
          return;
        }
        window.sessionStorage.setItem(CRASH_REPORT_SESSION_KEY, "1");
      }

      const rawDetails = [
        `[TvErrorBoundary] ${error?.name || "Error"}: ${error?.message || "Unknown error"}`,
        errorInfo?.componentStack ? `ComponentStack:${errorInfo.componentStack}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const payload = {
        user_id: null,
        category: "bug" as const,
        message: rawDetails.slice(0, 1500),
        app_version: GAME_CONFIG.VERSION,
        metadata: {
          source: "TvErrorBoundary",
          userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "unknown",
          screenWidth: typeof window !== "undefined" ? window.innerWidth : 0,
          screenHeight: typeof window !== "undefined" ? window.innerHeight : 0,
          pathname: typeof window !== "undefined" && window.location ? window.location.pathname : "",
        },
      };

      void Promise.resolve(supabase.from("feedback").insert(payload)).catch(() => {
        // Игнорируем ошибки сети при фоновой отправке краша
      });
    } catch {
      // Никогда не блокируем UI и перезагрузку экрана
    }
  }

  componentWillUnmount(): void {
    this.stopCountdown();
  }

  private startCountdown = (): void => {
    this.stopCountdown();
    const shouldReload = this.props.enableAutoReload !== false;

    if (!shouldReload) return;

    this.timerId = window.setInterval(() => {
      this.setState((prev) => {
        if (prev.countdown <= 1) {
          this.stopCountdown();
          this.handleReload();
          return { ...prev, countdown: 0 };
        }
        return { ...prev, countdown: prev.countdown - 1 };
      });
    }, 1000);
  };

  private stopCountdown = (): void => {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  };

  private handleReload = (): void => {
    try {
      this.props.onReset?.();
    } catch {}
    if (typeof window !== "undefined" && window.location) {
      window.location.reload();
    }
  };

  private handleManualReset = (): void => {
    this.stopCountdown();
    this.handleReload();
  };

  render(): ReactNode {
    const g = this.context?.t.gameplay ?? ru.gameplay;
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback && this.state.error) {
      return this.props.fallback(this.state.error, this.handleManualReset);
    }

    const errorMessage = g.theAppEncounteredAnErrorItWill;
    const totalSeconds = this.props.autoReloadSeconds ?? 5;
    const progressPercent = Math.max(0, Math.min(100, (this.state.countdown / totalSeconds) * 100));

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="fixed inset-0 z-critical bg-black text-white flex flex-col items-center justify-center p-6 sm:p-10 select-none overflow-hidden"
      >
        {/* Фоновые стилизованные световые акценты */}
        <div className="absolute inset-0 pointer-events-none opacity-20 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-rose-950 via-black to-black" />
        <div className="absolute inset-0 pointer-events-none opacity-10 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:40px_40px]" />

        {/* Главный блок аварийного протокола */}
        <div className="neo-modal-dossier neo-modal-dossier--danger relative z-10 max-w-2xl w-full rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center space-y-6">
          <div className="neo-modal-spine" />

          {/* Ярлык предупреждения */}
          <div className="neo-clearance-tag neo-clearance-tag--threat pr-3.5">
            <div className="neo-clearance-spine" />
            <div className="flex items-center gap-2 px-3 py-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span className="text-[11px] sm:text-xs font-mono font-bold tracking-widest uppercase text-rose-300">
                {g.systemFailureSafeMode}
              </span>
            </div>
          </div>

          {/* Акцидентный заголовок */}
          <h1 className="font-display font-black text-2xl sm:text-4xl 2xl:text-5xl text-rose-500 tracking-wider uppercase">
            {g.criticalSystemError}
          </h1>

          {/* Контейнер вывода текста ошибки приглушенным моноширинным шрифтом */}
          <div className="neo-dossier-folder neo-dossier-folder--threat flex-col w-full p-4 sm:p-5">
            <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-1.5 text-left flex items-center justify-between">
              <span>{g.exceptionReport}</span>
              <span className="text-rose-400 font-bold">FATAL_EXCEPTION</span>
            </div>
            <pre className="font-mono text-xs sm:text-sm text-zinc-300 text-left whitespace-pre-wrap break-words leading-relaxed max-h-48 overflow-y-auto">
              {errorMessage}
            </pre>
          </div>

          {/* Таймер автоматической перезагрузки */}
          <div className="flex flex-col items-center space-y-2 pt-1">
            <div className="font-mono text-xs sm:text-sm text-rose-400/90 tracking-widest uppercase flex items-center gap-2">
              <span>{g.automaticReloadIn}</span>
              <span className="inline-block min-w-[1.5rem] font-black text-rose-300 text-base tabular-nums">
                {this.state.countdown}
              </span>
              <span>{g.secCaps}</span>
            </div>

            {/* Полоса прогресса отсчета */}
            <div className="w-64 sm:w-80 h-1.5 bg-background-main/90 rounded-full overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-rose-700 to-rose-500 transition-[width] duration-1000 ease-linear"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Кнопка немедленной ручной перезагрузки */}
          <div className="neo-dossier-perforation w-full pt-5 flex justify-center">
            <button
              type="button"
              onClick={this.handleManualReset}
              className="min-h-[44px] px-6 py-2.5 rounded-lg border border-rose-500/50 bg-rose-950/50 hover:bg-rose-900/60 active:scale-95 text-rose-200 font-mono text-xs uppercase tracking-widest transition-[transform,background-color,border-color,color] duration-200 focus:outline-none focus:ring-2 focus:ring-rose-500 cursor-pointer"
            >
              {g.reloadNow}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
