import { I18nContext } from "../i18n/context";
import { ru } from "../i18n/ru";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { supabase, isSupabaseConfigured } from "../lib/supabase";
import { GAME_CONFIG } from "../config/gameConfig";
import { buildBugReportText, copyTextToClipboard, sanitizeSecretText } from "../utils/bugReport";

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
  autoReloadPaused?: boolean;
  report?: "sending" | "sent" | "failed";
  copyState?: "copied" | "failed";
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
    this.startCountdown();
  }

  private pauseAutoReload = (): void => {
    this.stopCountdown();
    if (!this.state.autoReloadPaused) {
      this.setState({ autoReloadPaused: true });
    }
  };

  private getSanitizedErrorDetails(): { kind: string; message: string; topStack: string } {
    const error = this.state.error;
    const kind =
      error instanceof TypeError
        ? "TypeError"
        : error instanceof RangeError
          ? "RangeError"
          : error?.name
            ? sanitizeSecretText(error.name)
            : "Error";
    const message = error?.message ? sanitizeSecretText(error.message) : "";
    const rawStackLines =
      typeof error?.stack === "string"
        ? error.stack
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        : [];
    const topStack = rawStackLines
      .slice(0, 4)
      .map((line) => sanitizeSecretText(line))
      .join(" | ");
    return { kind, message, topStack };
  }

  private copyReport = async (): Promise<void> => {
    this.pauseAutoReload();
    const { kind, message, topStack } = this.getSanitizedErrorDetails();
    const baseReport = buildBugReportText({ screen: "TvErrorBoundary", phase: "crash" });
    const extraLines = [
      `BoundaryError: ${kind}${message ? `: ${message}` : ""}`,
      ...(topStack ? [`TopStack: ${topStack}`] : []),
    ];
    const ok = await copyTextToClipboard(`${baseReport}\n${extraLines.join("\n")}`);
    this.setState({ copyState: ok ? "copied" : "failed" });
  };

  private sendReport = async () => {
    this.pauseAutoReload();
    if (!isSupabaseConfigured || this.state.report === "sending" || this.state.report === "sent") return;
    this.setState({ report: "sending" });
    try {
      const { data } = await supabase.auth.getSession();
      // Exception messages, URLs and stacks may contain private data; remote telemetry sends only the error kind.
      const error = this.state.error;
      const kind = error instanceof TypeError ? "TypeError" : error instanceof RangeError ? "RangeError" : "Error";
      const result = await supabase.from("feedback").insert({
        user_id: data.session?.user.id ?? null,
        category: "bug",
        message: "[TvErrorBoundary] " + kind,
        app_version: GAME_CONFIG.VERSION,
        metadata: { source: "TvErrorBoundary" },
      });
      this.setState({ report: result.error ? "failed" : "sent" });
    } catch {
      this.setState({ report: "failed" });
    }
  };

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

          {/* Акцидентный заголовок */}
          <h1 className="font-display font-black text-2xl sm:text-4xl 2xl:text-5xl text-rose-500 tracking-wider uppercase">
            {g.criticalSystemError}
          </h1>

          {/* Сообщение об ошибке */}
          <p className="font-sans text-sm sm:text-base text-zinc-300 max-w-lg leading-relaxed">
            {errorMessage}
          </p>

          {/* Таймер автоматической перезагрузки */}
          {!this.state.autoReloadPaused && (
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
          )}

          {/* Кнопки отчёта и немедленной ручной перезагрузки */}
          <div className="neo-dossier-perforation w-full pt-5 flex flex-wrap gap-2 justify-center">
            <button
              type="button"
              onClick={this.copyReport}
              className="min-h-[44px] px-4 rounded-neo-control border border-white/30 hover:border-white/50 text-xs font-mono uppercase tracking-wider text-zinc-200 focus:outline-none focus:ring-2 focus:ring-white cursor-pointer"
            >
              {this.state.copyState === "copied"
                ? (this.context?.t.settings?.reportBugCopied ?? ru.settings.reportBugCopied)
                : this.state.copyState === "failed"
                  ? (this.context?.t.feedback?.copyFailed ?? ru.feedback.copyFailed)
                  : this.context?.lang === "en"
                    ? "Copy bug report"
                    : "Скопировать баг-репорт"}
            </button>
            {isSupabaseConfigured && (
              <button
                type="button"
                onClick={this.sendReport}
                disabled={this.state.report === "sending" || this.state.report === "sent"}
                className="min-h-[44px] px-4 rounded-neo-control border border-white/30 text-xs focus:ring-2 focus:ring-white"
              >
                {this.state.report === "sent" ? g.reportSent : this.state.report === "failed" ? g.retryReport : g.sendReport}
              </button>
            )}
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
