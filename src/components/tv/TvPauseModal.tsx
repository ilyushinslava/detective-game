import { useTranslation } from "../../i18n/context";
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { TURN_GRACE_PERIOD_SECONDS } from '../../constants/gameRules';
import { getTvControllerJoinUrl } from '../../utils/tvControllerJoinUrl';
import { Button } from '../ui/Button';

export interface TvPauseModalProps {
  isOpen: boolean;
  focusedControl?: 'NONE' | 'CONTINUE' | 'RESTART' | 'EXIT';
  onClose?: () => void;
  onResume?: () => void;
  onRestart?: () => void;
  onExit?: () => void;
  hideExit?: boolean;
  activeDisconnected?: any;
  tvGraceLeft?: number;
  roomCode?: string;
  morseCode?: string;
  disconnectedPlayer?: {
    playerId?: string;
    name?: string;
  } | null;
  gracePeriodSeconds?: number;
}

export const TvPauseModal: React.FC<TvPauseModalProps> = ({
  isOpen,
  focusedControl = 'NONE',
  onClose,
  onResume,
  onRestart,
  onExit,
  hideExit = false,
  activeDisconnected: propActiveDisconnected,
  tvGraceLeft: propTvGraceLeft,
  roomCode,
  morseCode,
  disconnectedPlayer: propDisconnectedPlayer,
  gracePeriodSeconds = TURN_GRACE_PERIOD_SECONDS,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const effectiveDisconnected = propActiveDisconnected || propDisconnectedPlayer;
  const isDisconnected = Boolean(effectiveDisconnected);
  const pauseRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = pauseRef.current;
    if (!el) return;
    if (!isOpen && !isDisconnected) {
      el.setAttribute('inert', '');
      (el as HTMLDivElement & { inert?: boolean }).inert = true;
    } else {
      el.removeAttribute('inert');
      (el as HTMLDivElement & { inert?: boolean }).inert = false;
    }
  }, [isOpen, isDisconnected]);

  useEffect(() => {
    if (isOpen || isDisconnected) {
      const targetControl = focusedControl === 'NONE' ? 'CONTINUE' : focusedControl;
      pauseRef.current?.querySelector<HTMLElement>(`[data-pause-control="${targetControl}"]`)
        ?.focus({ preventScroll: true });
    }
  }, [focusedControl, isDisconnected, isOpen]);

  const initialSeconds: number = typeof propTvGraceLeft === 'number'
    ? propTvGraceLeft
    : (typeof effectiveDisconnected?.graceTimeoutSec === 'number'
        ? effectiveDisconnected.graceTimeoutSec
        : (gracePeriodSeconds ?? TURN_GRACE_PERIOD_SECONDS));

  const [timeLeft, setTimeLeft] = useState<number>(initialSeconds);

  useEffect(() => {
    if (typeof propTvGraceLeft === 'number') {
      setTimeLeft(propTvGraceLeft);
    }
  }, [propTvGraceLeft]);

  useEffect(() => {
    if (!isOpen && !isDisconnected) {
      setTimeLeft(initialSeconds);
      return;
    }

    if (!isDisconnected) return;

    // Если propTvGraceLeft не передаётся динамически извне, ведём локальный обратный отсчёт
    if (typeof propTvGraceLeft !== 'number') {
      setTimeLeft(initialSeconds);
      const interval = setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [isOpen, isDisconnected, initialSeconds, propTvGraceLeft, effectiveDisconnected]);

  const handleResume = () => {
    if (onResume) onResume();
    else if (onClose) onClose();
  };

  const isTimeExpired = isDisconnected && timeLeft === 0;

  const qrUrl = isDisconnected ? getTvControllerJoinUrl(roomCode) : '';
  const effectiveMorse = morseCode || '';

  // 1. Аварийный режим отключения игрока (2 колонки: статус + QR/Морзе)
  if (isDisconnected) {
    const rawName =
      effectiveDisconnected?.nickname ||
      effectiveDisconnected?.name;
    const playerName =
      rawName && !rawName.startsWith('client_') && rawName !== effectiveDisconnected?.clientId
        ? rawName
        : g.playerLabel;

    return (
      <div
        ref={pauseRef}
        role="dialog"
        aria-modal="true"
        aria-label={g.waitingForPlayerToReturnLabel}
        data-testid="tv-player-disconnected-banner"
        className="fixed top-0 right-0 bottom-0 left-0 h-screen h-[100dvh] z-popover flex items-center justify-center bg-neo-scrim/90 sm:bg-neo-scrim/85 p-6 select-none font-sans"
      >
        <div className={`neo-modal-dossier ${isTimeExpired ? 'neo-modal-dossier--danger' : ''} w-full max-w-4xl rounded-neo-panel p-8 relative transition-colors duration-300`}>
          <div className="neo-modal-spine" aria-hidden="true" />
          <div className="relative z-10 flex items-center justify-between pb-6 border-b border-white/10 space-x-4">
            <div className="flex flex-col space-y-2">
              <div
                className={`neo-clearance-tag ${
                  isTimeExpired ? 'neo-clearance-tag--threat' : 'neo-clearance-tag--law'
                } self-start`}
              >
                <div className="neo-clearance-spine" aria-hidden="true" />
                <div className="relative z-10 px-3 py-1 text-xs font-display uppercase tracking-wider text-zinc-100 font-bold">
                  {g.connectionInterruptedTurnTimerPaused}
                </div>
              </div>
              <h2 className="text-2xl font-bold tracking-wider text-zinc-100 uppercase font-display">
                {isTimeExpired ? g.timeExpired : g.waitingForPlayerToReconnect}
              </h2>
            </div>
            {roomCode && (
              <span className="font-mono text-sm tracking-widest text-zinc-300 bg-zinc-900 border border-white/10 px-3 py-1 rounded-xl self-start font-bold">
                #{roomCode}
              </span>
            )}
          </div>

          <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-8 py-6">
            {/* Левая колонка: статус, таймер, пояснения и действия */}
            <div className="flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="neo-dossier-folder neo-dossier-folder--threat">
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 flex-1 p-4">
                    <div className="text-xs uppercase tracking-wider text-zinc-400 font-display font-semibold mb-1">
                      {g.disconnectedPlayer}
                    </div>
                    <div className="text-lg font-bold text-zinc-100 flex items-center space-x-2 font-display">
                      <span className="text-rose-400">{playerName}</span>
                    </div>
                  </div>
                </div>

                <div className={`neo-dossier-folder ${isTimeExpired ? 'neo-dossier-folder--threat' : 'neo-dossier-folder--law'}`}>
                  <div className="neo-dossier-folder-spine" aria-hidden="true" />
                  <div className="relative z-10 flex-1 p-5 flex flex-col items-center justify-center text-center">
                    <div className="text-xs font-display uppercase text-zinc-400 tracking-widest mb-1 font-semibold">
                      {isTimeExpired ? g.timeExpired : g.reconnectionWindow}
                    </div>
                    <div
                      className={`text-5xl font-mono font-bold tracking-widest my-2 tabular-nums ${
                        isTimeExpired ? 'text-rose-500' : 'text-amber-400'
                      }`}
                    >
                      00:{timeLeft < 10 ? `0${timeLeft}` : timeLeft}
                    </div>
                    <div className="w-full bg-zinc-800 h-1.5 rounded-full overflow-hidden mt-2">
                      <div
                        className={`h-full transition-[width] duration-1000 ${
                          isTimeExpired ? 'bg-rose-600' : 'bg-amber-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.max(0, (timeLeft / (gracePeriodSeconds || TURN_GRACE_PERIOD_SECONDS)) * 100))}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs text-zinc-400 mt-3 max-w-xs leading-relaxed font-sans">
                      {g.sessionAndBoardSavedMatchPausedWhile}
                    </p>
                  </div>
                </div>
              </div>

              {/* Кнопки при отключении */}
              <div className="space-y-2.5 pt-2">
                <Button
                  variant="primary"
                  fullWidth
                  data-pause-control="CONTINUE"
                  tabIndex={0}
                  onClick={handleResume}
                  className={`font-sans font-bold tracking-wider uppercase text-sm ${
                    focusedControl === 'CONTINUE'
                      ? 'border-2 border-white ring-2 ring-white scale-105 shadow-[0_0_35px_rgba(59,130,246,0.65)]'
                      : ''
                  }`}
                >
                  {g.resumeGame}
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  {onRestart && (
                    <Button
                      variant="secondary"
                      tabIndex={0}
                      onClick={onRestart}
                      data-testid="tv-restart-btn"
                      data-pause-control="RESTART"
                      className={`font-sans font-bold text-xs tracking-wider uppercase ${
                        focusedControl === 'RESTART'
                          ? 'border-2 border-white ring-2 ring-white bg-white/20 text-white scale-105 shadow-[0_0_30px_rgba(255,255,255,0.45)]'
                          : ''
                      }`}
                    >
                      {g.restart}
                    </Button>
                  )}
                  {!hideExit && onExit && (
                    <Button
                      variant="danger"
                      tabIndex={0}
                      onClick={onExit}
                      data-testid="tv-exit-btn"
                      data-pause-control="EXIT"
                      className={`font-sans font-bold text-xs tracking-wider uppercase ${
                        focusedControl === 'EXIT'
                          ? 'border-2 border-white ring-2 ring-rose-500 scale-105 shadow-[0_0_35px_rgba(244,63,94,0.7)]'
                          : ''
                      }`}
                    >
                      {g.exitToMenu}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Правая колонка: QR-код для повторного входа и Морзе */}
            <div className="neo-dossier-folder neo-dossier-folder--law">
              <div className="neo-dossier-folder-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-6 space-y-4">
                <div className="text-center">
                  <div className="text-xs font-display uppercase tracking-widest text-zinc-200 font-bold mb-1">
                    {g.quickReconnect}
                  </div>
                  <div className="text-xs text-zinc-400 font-sans">
                    {g.scanTheQrCodeWithYourPhone}
                  </div>
                </div>

                {/* QR-код на белой подложке в рамке видоискателя */}
                <div className="relative p-2">
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-tr" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-bl" />
                  <span aria-hidden="true" className="neo-vf-corner neo-vf-br" />
                  <div className="p-3.5 bg-white rounded-xl shadow-lg flex items-center justify-center">
                    <QRCodeSVG
                      value={qrUrl}
                      size={160}
                      level="M"
                      marginSize={2}
                      bgColor="#FFFFFF"
                      fgColor="#000000"
                    />
                  </div>
                </div>

                {/* Код Морзе со светящимися пилюлями точек и тире */}
                {effectiveMorse && (
                  <div className="neo-dossier-perforation w-full text-center space-y-2 pt-3">
                    <div className="text-xs font-display font-bold uppercase tracking-[0.2em] text-zinc-300">
                      {g.backupEntryMorseCode}
                    </div>
                    <div className="flex flex-nowrap items-center justify-center space-x-2.5 py-1.5 w-full">
                      {effectiveMorse.replace(/\s+/g, '').split('').map((sym, idx) => (
                        <div
                          key={idx}
                          className={`flex items-center justify-center transition-colors shrink-0 border border-white/40 ${
                            sym === '.'
                              ? 'w-5 h-5 rounded-full bg-white shadow-[0_0_14px_rgba(255,255,255,0.95)]'
                              : 'w-11 h-5 rounded-full bg-white shadow-[0_0_14px_rgba(255,255,255,0.95)]'
                          }`}
                        />
                      ))}
                    </div>
                    {effectiveMorse.split(' ').map((chunk, idx) => (
                      <span key={idx} className="sr-only">
                        {chunk}
                      </span>
                    ))}
                    <div className="text-xs font-sans text-zinc-400">
                      {g.tapDotHoldDash}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Стандартное меню паузы ТВ (по Escape / кнопке пульта)
  return (
    <div
      ref={pauseRef}
      role={isOpen ? 'dialog' : undefined}
      aria-modal={isOpen ? true : undefined}
      aria-label={isOpen ? g.matchPaused : undefined}
      aria-hidden={!isOpen}
      className={`fixed top-0 right-0 bottom-0 left-0 h-screen h-[100dvh] z-50 flex items-center justify-center bg-neo-scrim/90 sm:bg-neo-scrim/85 p-6 select-none transition-opacity duration-[var(--neo-screen-duration)] ease-[var(--neo-screen-ease)] ${
        isOpen ? 'opacity-100 pointer-events-auto' : 'invisible opacity-0 pointer-events-none'
      }`}
    >
      <div className="neo-modal-dossier w-full max-w-md p-6 sm:p-8 rounded-neo-panel space-y-5 text-center">
        <div className="neo-modal-spine" aria-hidden="true" />
        <div className="relative z-10 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center space-x-3">
            <span className="text-blue-400 text-xl font-mono">❚❚</span>
            <span className="text-xl sm:text-2xl font-display font-black uppercase text-white tracking-wider">
              {g.matchPausedCaps}
            </span>
          </div>
          {roomCode && (
            <span className="font-mono text-xs tracking-widest text-zinc-300 bg-zinc-900 border border-white/15 px-2.5 py-1 rounded">
              #{roomCode}
            </span>
          )}
        </div>

        <p className="relative z-10 text-sm sm:text-base text-zinc-300 leading-relaxed text-left font-sans">
          {g.matchPausedOnTvChooseAnAction}
        </p>

        <div className="relative z-10 space-y-3.5">
          <Button
            variant="primary"
            fullWidth
            data-tv-focus-primary="true"
            data-pause-control="CONTINUE"
            tabIndex={0}
            onClick={handleResume}
            className={`font-sans font-bold text-sm tracking-wider uppercase ${
              focusedControl === 'CONTINUE'
                ? 'border-2 border-white ring-2 ring-white scale-105 shadow-[0_0_35px_rgba(59,130,246,0.65)]'
                : ''
            }`}
          >
            <span>{g.resumeCaps}</span>
          </Button>

          {onRestart && (
            <Button
              variant="secondary"
              fullWidth
              tabIndex={0}
              onClick={onRestart}
              data-testid="tv-restart-btn"
              data-pause-control="RESTART"
              className={`font-sans font-bold text-sm tracking-wider uppercase ${
                focusedControl === 'RESTART'
                  ? 'border-2 border-white ring-2 ring-white bg-white/20 text-white scale-105 shadow-[0_0_30px_rgba(255,255,255,0.45)]'
                  : ''
              }`}
            >
              <span>{g.restartMatchCaps}</span>
            </Button>
          )}

          {!hideExit && onExit && (
            <Button
              variant="danger"
              fullWidth
              tabIndex={0}
              onClick={onExit}
              data-testid="tv-exit-btn"
              data-pause-control="EXIT"
              className={`font-sans font-bold text-sm tracking-wider uppercase ${
                focusedControl === 'EXIT'
                  ? 'border-2 border-white ring-2 ring-rose-500 scale-105 shadow-[0_0_35px_rgba(244,63,94,0.7)]'
                  : ''
              }`}
            >
              <span>{g.exitToMainMenu}</span>
            </Button>
          )}
        </div>

        <div className="relative z-10 neo-dossier-perforation pt-3.5 text-xs sm:text-sm font-sans text-zinc-400 text-left">
          {g.pressEscOnTheRemoteOrBack}
        </div>
      </div>
    </div>
  );
};

export default TvPauseModal;
